// Pacing simulator: simulated players check in on a schedule, do farm chores, buy upgrades and
// play mini-games, using the real rules from shared/. Reports when milestones happen.
//
//   npm run sim                         default: 2 players, 14 days
//   npm run sim -- --days 30 --players 4 --sessions 3 --minutes 15 --hit 0.6
import {
  BUILDINGS, BUILDING_DEFS, FARM_TILES, RECIPES, SEEDS, SKILLS, SPRINKLER_COST, SPRINKLER_LEVEL, TERRAIN, TIERS,
  actions, bestMentor, canAfford, craftResult, effLevel, emptyResources, farmSize, fmtDelta, isBuilding, isUnlocked,
  levelFromXp, maxCrafts, maxLevel, mineDepth, normalizePlayer, stats, CRAFT_RUN, SKILL_BUILDING, TOOL_SKILLS, SLOTS, CRAFTS, BAG_SLOTS, inv, item, fits, forageLeft, soilGrade, terrainAt, tileView, toolCost,
  upgradeCost, workSlots, postOf, goals, POST_RATES, dailyVein, PROJECTS, PROJECT_IDS, isDone, isResource, projectOf,
  type BuildingId, type Delta, type Player, type RunResult, type SeedId, type Skill, type Town,
  claimRaid, hitRaid, raidShare,
} from '../shared/game.ts';
import { cacheSize, diveSamples } from './mineBot.ts';

// ---------- Config ----------

const args = Object.fromEntries(
  process.argv.slice(2).reduce<[string, string][]>((acc, a, i, arr) => (a.startsWith('--') ? [...acc, [a.slice(2), arr[i + 1] ?? '']] : acc), []),
);
const DAYS = Number(args.days ?? 14);
const N_PLAYERS = Number(args.players ?? 2);
const SESSIONS = Number(args.sessions ?? 5); // check-ins per day per player
const MINUTES = Number(args.minutes ?? 10); // minutes per check-in
const HIT = Number(args.hit ?? 0); // reflex-game hit rate override (0 = per-tier defaults)
const SEED = Number(args.seed ?? 1);

const HIT_BY_TIER = [0.75, 0.65, 0.58, 0.5];
const FOCUS: Skill[][] = [
  ['mining', 'smelting', 'blacksmithing'],
  ['farming', 'grinding', 'cooking', 'mining'],
  ['mining', 'grinding', 'cooking'],
  ['farming', 'smelting', 'blacksmithing', 'mining'],
];
const NAMES = ['Ari', 'Bea', 'Cam', 'Dee'];

let rngState = SEED >>> 0;
const rng = () => {
  rngState = (rngState + 0x6d2b79f5) >>> 0;
  let t = rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// ---------- Setup ----------

const T0 = Date.UTC(2027, 0, 1);
const DAY = 86_400_000;

function newSimTown(): Town {
  const b = (level: number) => ({ level, readyAt: T0, lastCollected: T0 });
  return {
    code: 'SIM' + SEED,
    name: 'Simtown',
    createdAt: T0,
    resources: emptyResources(),
    buildings: { townhall: b(1), mine: b(1), farm: b(1), smelter: b(0), mill: b(0), market: b(0), forge: b(0), kitchen: b(0) },
    farm: Array.from({ length: FARM_TILES }, (_, idx) => ({ idx, state: { s: 'wild' as const }, rev: 0 })),
    players: NAMES.slice(0, N_PLAYERS).map((n) => normalizePlayer(n, n, {}, {})),
    feed: [],
  };
}

let town = newSimTown();
const me = (id: string) => town.players.find((p) => p.id === id)!;
const playedMs: Record<string, number> = {};
const playedBy: Record<string, Partial<Record<Skill, number>>> = {};

// ---------- Milestones ----------

const milestones: { t: number; text: string }[] = [];
const seen = new Set<string>();
function mark(key: string, t: number, text: string) {
  if (seen.has(key)) return;
  seen.add(key);
  milestones.push({ t, text });
}
function checkMilestones(now: number) {
  for (const id of BUILDINGS) {
    const b = town.buildings[id];
    const lvl = effLevel(b, now);
    for (let l = 1; l <= lvl; l++) {
      const when = l === b.level && !isBuilding(b, now) ? Math.min(now, b.readyAt) : now;
      mark(`b:${id}:${l}`, when, l === 1 && id !== 'townhall' && id !== 'mine' && id !== 'farm'
        ? `🏗️ ${BUILDING_DEFS[id].name} built` : `⬆️ ${BUILDING_DEFS[id].name} level ${l}`);
    }
  }
  for (const p of town.players) {
    for (const s of SKILLS) {
      const l = levelFromXp(p.xp[s]);
      for (const m of [5, 10, 15, 20]) if (l >= m) mark(`s:${p.id}:${s}:${m}`, now, `⭐ ${p.name} ${s} level ${m}`);
      if (p.tools[s] >= 1) mark(`t:${p.id}:${s}:1`, now, `🎒 ${p.name} first ${s} tool upgrade`);
      if (p.tools[s] >= 3) mark(`t:${p.id}:${s}:3`, now, `🎒 ${p.name} ${s} tool level 3`);
    }
  }
  if (town.resources.gems > 0) mark('gem', now, '💎 First gem');
  if (town.farm.some((f) => f.state.spr)) mark('spr', now, '🚿 First sprinkler');
  for (const [k, label] of [['barley', '🌿 First barley planted'], ['golden', '✨ First golden wheat planted']] as const)
    if (town.farm.some((f) => f.state.s === 'growing' && f.state.seed === k)) mark(`seed:${k}`, now, label);
}

// ---------- Player behaviour ----------

function tryDo(fn: () => Town): boolean {
  try { town = fn(); return true; } catch { return false; }
}

function farmChores(pid: string, now: number) {
  const size = farmSize(effLevel(town.buildings.farm, now));
  for (let idx = 0; idx < size; idx++) {
    const v = tileView(town.farm[idx].state, now, idx, town.code);
    const p = me(pid);
    if (v.s === 'growing' && v.ripe) {
      try { const r = actions.harvest(town, p, idx, now); town = r.town; } catch { /* */ }
    }
  }
  for (let idx = 0; idx < size; idx++) {
    const v = tileView(town.farm[idx].state, now, idx, town.code);
    const p = me(pid);
    const lvl = levelFromXp(p.xp.farming);
    if (v.s === 'tilled') {
      // best seed this soil and level allow, that we have seeds for
      for (const s of (Object.keys(SEEDS) as SeedId[]).reverse())
        if (SEEDS[s].minLevel <= lvl && SEEDS[s].minSoil <= soilGrade(v) && tryDo(() => actions.plant(town, p, idx, s, now).town)) break;
    }
    if (v.s === 'wild' && stats(town, pid, now).hoe >= TERRAIN[terrainAt(idx)].hoe) {
      const busy = town.farm.filter((f) => f.state.s === 'tilling' && f.state.by === pid && now < f.state.until).length;
      if (busy < workSlots(lvl)) tryDo(() => actions.till(town, p, idx, now).town);
    }
  }
  for (let idx = 0; idx < size; idx++) tryDo(() => actions.water(town, me(pid), idx, now).town);
}

/** Greedy shopping, in priority order. Returns true if something was bought. */
function shop(pid: string, now: number): boolean {
  const p = me(pid);
  const th = town.buildings.townhall;
  const buildable = (id: BuildingId) => {
    const b = town.buildings[id];
    return !isBuilding(b, now) && isUnlocked(town, id, now) && b.level < maxLevel(town, id, now) && canAfford(town.resources, upgradeCost(id, b.level));
  };
  // 1. new buildings  2. town hall  3. personal tools for skills you play  4. sprinkler  5. other upgrades
  if (raidShare(town, pid, now) && tryDo(() => claimRaid(town, pid, now))) return true;
  const newOnes = BUILDINGS.filter((id) => town.buildings[id].level === 0 && buildable(id));
  if (newOnes.length) return tryDo(() => actions.startUpgrade(town, newOnes[0], now));
  if (buildable('townhall') && th.level < 5) return tryDo(() => actions.startUpgrade(town, 'townhall', now));
  for (const s of FOCUS[town.players.indexOf(p) % FOCUS.length])
    if (TOOL_SKILLS.includes(s) && effLevel(town.buildings[SKILL_BUILDING[s]], now) > 0 && inv(p).wages >= toolCost(s, p.tools[s]) && tryDo(() => actions.upgradeTool(town, pid, s))) return true;
  // gear: craft the next level of each slot (buying wood/fiber with wages if short), then equip it
  for (const slot of SLOTS) {
    const cur = inv(me(pid)).equip[slot];
    const next = `${slot}:${cur ? item(cur).level! + 1 : 1}`;
    const r = CRAFTS.find((c) => c.out === next);
    if (!r) continue;
    for (const [id, n] of Object.entries(r.items)) {
      const short = n - (inv(me(pid)).bag[id] ?? 0);
      if (short > 0 && (id === 'wood' || id === 'fiber')) tryDo(() => actions.buy(town, pid, id, short, now));
    }
    if (tryDo(() => actions.craft(town, pid, next, now))) return true;
  }
  // market: keep some seeds in storage, sell surplus for coins
  if (effLevel(town.buildings.market, now) >= 1) {
    // sell only what the next Town Hall upgrade (x2 buffer) doesn't need
    const need = upgradeCost('townhall', town.buildings.townhall.level);
    for (const r of ['stone', 'ore', 'wheat', 'bars', 'flour', 'gear', 'meals'] as const) {
      const keep = 2 * (need[r] ?? 0) + 100;
      if (town.resources[r] > keep + 50) tryDo(() => actions.sell(town, r, town.resources[r] - keep, now));
    }
    for (const id of ['seed:golden', 'seed:barley', 'seed:wheat'])
      if ((town.storage?.items[id] ?? 0) < 4 && tryDo(() => actions.buy(town, pid, id, 2, now))) return true;
  }
  // town project: give coins/items and anything beyond what the next Town Hall needs
  for (const proj of PROJECT_IDS.filter((id) => !isDone(town, id) && effLevel(th, now) >= PROJECTS[id].townhall)) {
    const need = upgradeCost('townhall', th.level);
    for (const [k, n] of Object.entries(PROJECTS[proj].needs)) {
      const have = isResource(k) ? town.resources[k] - (k === 'coins' ? 0 : 2 * (need[k] ?? 0)) : inv(me(pid)).bag[k] ?? 0;
      const give = Math.min(Math.floor(have), n - (projectOf(town, proj).given[k] ?? 0));
      if (give > 0 && tryDo(() => actions.contribute(town, pid, proj, k, give, now)) && isDone(town, proj)) {
        mark(proj, now, `${PROJECTS[proj].icon} ${PROJECTS[proj].name} finished`);
        return true;
      }
    }
  }
  if (levelFromXp(p.xp.farming) >= SPRINKLER_LEVEL && canAfford(town.resources, SPRINKLER_COST)) {
    const size = farmSize(effLevel(town.buildings.farm, now));
    const idx = town.farm.findIndex((f) => f.idx < size && !f.state.spr && f.state.s === 'growing');
    if (idx >= 0) return tryDo(() => actions.sprinkler(town, p, idx, now).town);
  }
  const others = BUILDINGS.filter((id) => id !== 'townhall' && town.buildings[id].level > 0 && buildable(id))
    .sort((a, b) => town.buildings[a].level - town.buildings[b].level);
  if (others.length) return tryDo(() => actions.startUpgrade(town, others[0], now));
  return false;
}

/** Play one mini-game run; returns ms spent (0 if it couldn't be played). */
function playOnce(pid: string, skill: Skill, now: number): number {
  const p = me(pid);
  const lvl = levelFromXp(p.xp[skill]);
  const tier = TIERS.reduce((best, t, i) => (lvl >= t.minLevel ? i : best), 0);
  const building = BUILDINGS.find((b) => BUILDING_DEFS[b].skill === skill)!;
  if (effLevel(town.buildings[building], now) < 1) return 0;
  let r: RunResult, ms: number;
  if (skill === 'mining') {
    const samples = diveSamples({
      tier, depth: mineDepth(effLevel(town.buildings.mine, now)), bagFree: 4,
      vein: dailyVein(town.code, now, mineDepth(effLevel(town.buildings.mine, now))),
      stats: (({ swingMs, moveMs, pickPower, maxEnergy, 'yield.mining': y }) => ({ swingMs, moveMs, pickPower, maxEnergy, 'yield.mining': y }))(stats(town, pid, now)),
    });
    const s = samples[Math.floor(rng() * samples.length)];
    r = s.result; ms = s.ms + 10_000; // + walking in/out
  } else if (RECIPES[skill]) {
    // a sensible player: make what the town still needs, otherwise only craft with spare inputs
    const need = upgradeCost('townhall', town.buildings.townhall.level);
    const outNeeded = Object.keys(RECIPES[skill]!.output).some((r) => town.resources[r as keyof Delta] < 2 * (need[r as keyof Delta] ?? 0));
    const spare = { ...town.resources };
    for (const [r, n] of Object.entries(need)) spare[r as keyof Delta] = Math.max(0, spare[r as keyof Delta] - n!);
    const max = maxCrafts(outNeeded ? town.resources : spare, RECIPES[skill]!);
    if (max === 0) return 0;
    const m = CRAFT_RUN[skill as keyof typeof CRAFT_RUN](tier);
    const hit = HIT || HIT_BY_TIER[tier];
    const successes = Math.min(max, Math.round(m.attempts * hit * (0.85 + rng() * 0.3)));
    r = craftResult(skill, tier, successes, stats(town, pid, now)[`yield.${skill}`]);
    ms = (m.secs + 10) * 1000;
  } else return 0;
  const mm = stats(town, pid, now)[`xp.${skill}`];
  if (r.items) r = { ...r, items: Object.fromEntries(Object.entries(r.items).filter(([id, n]) => fits(inv(me(pid)).bag, { [id]: n }, BAG_SLOTS))) };
  if (!tryDo(() => hitRaid(actions.applyRun(town, pid, skill, r, mm), pid, skill === 'mining' ? Math.floor(r.xp * mm) : 0, now))) return 0;
  (playedBy[pid] ??= {})[skill] = ((playedBy[pid][skill] ?? 0) + ms);
  return ms;
}

function session(pid: string, start: number) {
  let now = start;
  const end = start + MINUTES * 60_000;
  town = actions.collect(town, now).town;
  { // passive work where the Town Hall goal points (the scarcest need's producer), else the mine
    const me = town.players.find((p) => p.id === pid)!;
    const to = goals(town, me, now).find((g) => g.icon === '🏛️')?.open;
    const want = to && POST_RATES[to as BuildingId] ? (to as BuildingId) : 'mine';
    if (postOf(me) !== want) tryDo(() => actions.post(town, pid, want, now));
  }
  forageLeft(town, now).forEach((id, spot) => { if (id) tryDo(() => actions.forage(town, pid, spot, now)); });
  farmChores(pid, now);
  now += 30_000; // chores take a moment
  while (shop(pid, now)) { /* buy everything worthwhile */ }
  const prefs = FOCUS[town.players.findIndex((p) => p.id === pid) % FOCUS.length];
  let turn = Math.floor(rng() * prefs.length);
  while (now < end) {
    let spent = 0;
    // rotate through the player's skills so crafting chains actually get played
    for (let k = 0; k < prefs.length && !spent; k++) spent = playOnce(pid, prefs[(turn + k) % prefs.length], now);
    turn++;
    if (!spent) spent = playOnce(pid, 'mining', now);
    if (!spent) break;
    now += spent;
    while (shop(pid, now)) { /* */ }
  }
  farmChores(pid, now); // water again on the way out
  playedMs[pid] = (playedMs[pid] ?? 0) + (Math.min(now, end) - start);
  checkMilestones(now);
}

// ---------- Run ----------

const started = performance.now();
const schedule: { t: number; pid: string }[] = [];
for (let d = 0; d < DAYS; d++) {
  town.players.forEach((p, i) => {
    for (let k = 0; k < SESSIONS; k++) {
      const hour = 8 + (14 * k) / Math.max(1, SESSIONS - 1) + i * 0.4 + (rng() - 0.5); // spread 8:00–22:00
      schedule.push({ t: T0 + d * DAY + hour * 3_600_000, pid: p.id });
    }
  });
}
schedule.sort((a, b) => a.t - b.t);
const daily: string[] = [];
let nextDay = T0 + DAY;
for (const s of schedule) {
  while (s.t >= nextDay) {
    checkMilestones(nextDay);
    daily.push(`Day ${Math.round((nextDay - T0) / DAY)}: ${fmtDelta(town.resources) || '-'} · TH ${effLevel(town.buildings.townhall, nextDay)}`);
    nextDay += DAY;
  }
  session(s.pid, s.t);
}
checkMilestones(T0 + DAYS * DAY);

// ---------- Report ----------

const fmtT = (t: number) => {
  const d = Math.floor((t - T0) / DAY) + 1;
  const h = new Date(t).getUTCHours(), m = new Date(t).getUTCMinutes();
  return `Day ${String(d).padStart(2)} ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};
console.log(`\nKinstead pacing sim — ${N_PLAYERS} players, ${DAYS} days, ${SESSIONS}×${MINUTES}min/day each, seed ${SEED}\n`);
console.log('Milestones');
for (const m of milestones.sort((a, b) => a.t - b.t)) console.log(`  ${fmtT(m.t)}  ${m.text}`);
console.log('\nEnd of each day (town stock)');
for (const d of daily) console.log('  ' + d);
console.log('\nPlayers');
for (const p of town.players) {
  const skills = SKILLS.map((s) => `${s} ${levelFromXp(p.xp[s])}`).join(', ');
  const tools = SKILLS.filter((s) => p.tools[s]).map((s) => `${s} ${p.tools[s]}`).join(', ') || 'none';
  const by = Object.entries(playedBy[p.id] ?? {}).map(([k, v]) => `${k} ${Math.round(v! / 60_000)}m`).join(', ');
  console.log(`  ${p.name}: played ${Math.round((playedMs[p.id] ?? 0) / 3_600_000 * 10) / 10}h (${by})\n    levels: ${skills}\n    tools: ${tools}`);
}
console.log(`\nFarm: ${town.farm.filter((f) => f.state.s === 'growing').length} growing, ${town.farm.filter((f) => f.state.spr).length} sprinklers`);
console.log(`Sim took ${Math.round(performance.now() - started)}ms (${cacheSize()} mine parameter sets played)\n`);
console.log('Projects: ' + PROJECT_IDS.map((id) => `${PROJECTS[id].icon} ${isDone(town, id) ? 'done' : Object.entries(PROJECTS[id].needs).map(([k, n]) => `${k} ${projectOf(town, id).given[k] ?? 0}/${n}`).join(' ')}`).join('\n  '));
console.log('Bags: ' + town.players.map((p) => JSON.stringify(inv(p).bag)).join(' | '));
