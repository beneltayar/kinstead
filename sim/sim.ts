// Pacing simulator: simulated players check in on a schedule, do farm chores, buy upgrades and
// play mini-games, using the real rules from shared/. Reports when milestones happen.
//
//   npm run sim                         default: 2 players, 14 days
//   npm run sim -- --days 30 --players 4 --sessions 3 --minutes 15 --hit 0.6
import {
  BUILDINGS, BUILDING_DEFS, FARM_TILES, RECIPES, SEEDS, SKILLS, SPRINKLER_COST, SPRINKLER_LEVEL, TERRAIN, TIERS,
  actions, bestMentor, canAfford, craftResult, effLevel, emptyResources, farmSize, fmtDelta, isBuilding, isUnlocked,
  levelFromXp, maxCrafts, maxLevel, mineDepth, normalizePlayer, stats, soilGrade, terrainAt, tileView, toolCost,
  upgradeCost, workSlots,
  type BuildingId, type Delta, type Player, type RunResult, type SeedId, type Skill, type Town,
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
    buildings: { townhall: b(1), mine: b(1), farm: b(1), smelter: b(0), mill: b(0), forge: b(0), kitchen: b(0) },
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
      // best seed this soil, level and wallet allow
      const seed = (Object.keys(SEEDS) as SeedId[]).reverse().find((s) =>
        SEEDS[s].minLevel <= lvl && SEEDS[s].minSoil <= soilGrade(v) && canAfford(town.resources, SEEDS[s].cost));
      if (seed) tryDo(() => actions.plant(town, p, idx, seed, now).town);
    }
    if (v.s === 'wild' && p.tools.farming >= TERRAIN[terrainAt(idx)].hoe) {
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
  const newOnes = BUILDINGS.filter((id) => town.buildings[id].level === 0 && buildable(id));
  if (newOnes.length) return tryDo(() => actions.startUpgrade(town, newOnes[0], now));
  if (buildable('townhall') && th.level < 5) return tryDo(() => actions.startUpgrade(town, 'townhall', now));
  for (const s of FOCUS[town.players.indexOf(p) % FOCUS.length])
    if (canAfford(town.resources, toolCost(s, p.tools[s]))) return tryDo(() => actions.upgradeTool(town, pid, s));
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

const CRAFT_MODEL: Record<string, (tier: number) => { attempts: number; secs: number }> = {
  smelting: () => ({ attempts: 17, secs: 25 }),
  grinding: (tier) => ({ attempts: Math.floor((20 * (160 + tier * 60)) / 360), secs: 20 }),
  blacksmithing: () => ({ attempts: 12, secs: 15 }),
  cooking: (tier) => ({ attempts: Math.floor(30 / (1.2 + (3 + tier) * 1.15)), secs: 30 }),
};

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
      tier, depth: mineDepth(effLevel(town.buildings.mine, now)),
      stats: (({ swingMs, moveMs, pickPower, maxEnergy, 'yield.mining': y }) => ({ swingMs, moveMs, pickPower, maxEnergy, 'yield.mining': y }))(stats(town, pid, now)),
    });
    const s = samples[Math.floor(rng() * samples.length)];
    r = s.result; ms = s.ms + 10_000; // + walking in/out
  } else if (RECIPES[skill]) {
    const max = maxCrafts(town.resources, RECIPES[skill]!);
    if (max === 0) return 0;
    const m = CRAFT_MODEL[skill](tier);
    const hit = HIT || HIT_BY_TIER[tier];
    const successes = Math.min(max, Math.round(m.attempts * hit * (0.85 + rng() * 0.3)));
    r = craftResult(skill, tier, successes, stats(town, pid, now)[`yield.${skill}`]);
    ms = (m.secs + 10) * 1000;
  } else return 0;
  const mm = stats(town, pid, now)[`xp.${skill}`];
  if (!tryDo(() => actions.applyRun(town, pid, skill, r, mm))) return 0;
  (playedBy[pid] ??= {})[skill] = ((playedBy[pid][skill] ?? 0) + ms);
  return ms;
}

function session(pid: string, start: number) {
  let now = start;
  const end = start + MINUTES * 60_000;
  town = actions.collect(town, now).town;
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
