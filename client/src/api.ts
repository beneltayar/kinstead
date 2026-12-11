// Supabase persistence. Game rules live in shared/game.ts (the client is authoritative);
// these functions mirror each local action in the database. Shared resources change through
// an atomic add_res RPC; buildings and farm tiles use compare-and-set so players don't clobber.
import { createClient, type Session as AuthSession } from '@supabase/supabase-js';
import {
  BUILDINGS, FARM_TILES, emptyResources, fmtDelta, levelFromXp, negate, normalizePlayer, pendingProduction,
  sumDelta, upgradeCost, buildDurationMs, BUILDING_DEFS, TOOL_NAMES, SKILL_ICON, PERK_DEFS,
  type BuildingId, type PerkId, type Delta, type FarmTile, type Player, type RunResult, type Skill, type Town,
} from '../../shared/game.ts';

const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
export const CONFIGURED = Boolean(URL && KEY);

export const sb = createClient(URL || 'http://localhost', KEY || 'missing', { db: { schema: 'kinstead' } });

// ---------- Auth ----------

export const getAuthSession = async () => (await sb.auth.getSession()).data.session;
export const onAuth = (fn: (s: AuthSession | null) => void) =>
  sb.auth.onAuthStateChange((_e, s) => fn(s)).data.subscription;
export const signIn = () =>
  sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin + window.location.pathname } });
export const signOut = () => sb.auth.signOut();
export const displayName = (s: AuthSession) => {
  const m = s.user.user_metadata ?? {};
  return String(m.full_name ?? m.name ?? s.user.email ?? 'Player').split(' ')[0];
};

// ---------- Helpers ----------

function check<T>(r: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (r.error) throw new Error(r.error.message);
  return r.data as NonNullable<T>;
}
const iso = (ms: number) => new Date(ms).toISOString();

/** Raw timestamps from the DB, for exact compare-and-set. */
const rawCollected = new Map<string, string>();

async function addRes(code: string, d: Delta): Promise<void> {
  if (DEMO) return;
  const delta = Object.fromEntries(Object.entries(d).filter(([, v]) => v));
  if (!Object.keys(delta).length) return;
  if (!check(await sb.rpc('add_res', { p_code: code, delta }))) throw new Error('Not enough resources');
}
async function log(code: string, text: string) {
  if (DEMO) return;
  check(await sb.from('feed').insert({ town_code: code, text }));
}
async function setXp(code: string, me: Player) {
  if (DEMO) return;
  check(await sb.from('members').update({ xp: me.xp, tools: me.tools }).eq('town_code', code).eq('user_id', me.id));
}

// ---------- Reads ----------

export async function myTowns(): Promise<{ code: string; name: string }[]> {
  const uid = (await getAuthSession())?.user.id;
  const rows = check(await sb.from('members').select('town_code, towns(name)').eq('user_id', uid!));
  return (rows as unknown as { town_code: string; towns: { name: string } | null }[]).map((r) => ({
    code: r.town_code,
    name: r.towns?.name ?? r.town_code,
  }));
}

/** Create any building / farm rows a town doesn't have yet (new content, older towns). */
async function ensureRows(code: string, haveBuildings: Set<string>, haveTiles: Set<number>) {
  const b = BUILDINGS.filter((id) => !haveBuildings.has(id)).map((id) => ({ town_code: code, id, level: 0 }));
  const f = [...Array(FARM_TILES).keys()].filter((i) => !haveTiles.has(i)).map((idx) => ({ town_code: code, idx }));
  if (b.length) check(await sb.from('buildings').upsert(b, { ignoreDuplicates: true }));
  if (f.length) check(await sb.from('farm_tiles').upsert(f, { ignoreDuplicates: true }));
  return b.length + f.length > 0;
}

// ---------- Dev-only offline demo (?demo): a fake town kept in memory ----------
export const DEMO = import.meta.env.DEV && new URLSearchParams(location.search).has('demo');
export let demoTown: Town | null = null;
export const setDemoTown = (t: Town) => { if (DEMO) demoTown = t; };
function makeDemoTown(): Town {
  const now = Date.now();
  const b = (level: number, agoMin = 0) => ({ level, readyAt: now - 1, lastCollected: now - agoMin * 60_000 });
  return {
    code: 'DEMO', name: 'Demo Town', createdAt: now,
    resources: { ...emptyResources(), stone: 400, ore: 200, wheat: 300, bars: 40, flour: 30, gems: 3 },
    buildings: { townhall: b(2), mine: b(2, 120), farm: b(1), smelter: { level: 1, readyAt: now + 90_000, lastCollected: now }, mill: b(1), forge: b(0), kitchen: b(0) },
    farm: [...Array(FARM_TILES).keys()].map((idx) => ({ idx, rev: 0, state: idx === 1 ? { s: 'growing', seed: 'sprouts', planted: now - 20_000, need: 40_000, grown: 20_000, since: now, w: now + 600_000 } : idx === 2 ? { s: 'growing', seed: 'sprouts', planted: now - 60_000, need: 40_000, grown: 40_000, since: now } : idx === 3 ? { s: 'tilled' } : { s: 'wild' } } as FarmTile)),
    players: [normalizePlayer('me', 'You', { mining: 1400, farming: 300 }, {}), normalizePlayer('gf', 'Partner', { mining: 50, farming: 2000 }, {})],
    feed: [{ t: now, text: 'Demo mode — nothing is saved' }],
  };
}

export async function getTown(code: string): Promise<Town> {
  if (DEMO) return (demoTown ??= makeDemoTown());
  const [t, m, b, ft, f] = await Promise.all([
    sb.from('towns').select('*').eq('code', code).single(),
    sb.from('members').select('*').eq('town_code', code).order('joined_at'),
    sb.from('buildings').select('*').eq('town_code', code),
    sb.from('farm_tiles').select('*').eq('town_code', code).order('idx'),
    sb.from('feed').select('t, text').eq('town_code', code).order('t', { ascending: false }).limit(50),
  ]);
  const town = check(t);
  const bRows = check(b);
  const tRows = check(ft);
  if (await ensureRows(code, new Set(bRows.map((r) => r.id)), new Set(tRows.map((r) => r.idx)))) return getTown(code);

  const buildings = {} as Town['buildings'];
  for (const row of bRows) {
    if (!(BUILDINGS as readonly string[]).includes(row.id)) continue;
    rawCollected.set(`${code}:${row.id}`, row.last_collected);
    buildings[row.id as BuildingId] = {
      level: row.level,
      readyAt: Date.parse(row.ready_at),
      lastCollected: Date.parse(row.last_collected),
    };
  }
  return {
    code,
    name: town.name,
    createdAt: Date.parse(town.created_at),
    resources: { ...emptyResources(), ...town.res },
    buildings,
    farm: tRows.map((r): FarmTile => ({ idx: r.idx, state: r.state, rev: r.rev })),
    players: check(m).map((r) => normalizePlayer(r.user_id, r.name, r.xp, r.tools)),
    feed: check(f).map((e) => ({ t: Date.parse(e.t), text: e.text })),
  };
}

/** Calls onChange whenever anything in the town changes. Returns unsubscribe. */
export function watchTown(code: string, onChange: () => void): () => void {
  if (DEMO) return () => {};
  const ch = sb.channel(`town:${code}`);
  for (const table of ['members', 'buildings', 'feed', 'farm_tiles'])
    ch.on('postgres_changes', { event: '*', schema: 'kinstead', table, filter: `town_code=eq.${code}` }, onChange);
  ch.on('postgres_changes', { event: '*', schema: 'kinstead', table: 'towns', filter: `code=eq.${code}` }, onChange);
  ch.subscribe();
  return () => void sb.removeChannel(ch);
}

// ---------- Town membership ----------

export async function createTown(townName: string, playerName: string): Promise<string> {
  return check(await sb.rpc('create_town', { town_name: townName, player_name: playerName }));
}

export async function joinTown(code: string, playerName: string): Promise<string> {
  const r = await sb.from('members').insert({ town_code: code, name: playerName.slice(0, 24) });
  if (r.error?.code === '23503') throw new Error('Town not found');
  if (r.error && r.error.code !== '23505') throw new Error(r.error.message); // 23505 = already a member
  if (!r.error) await log(code, `${playerName} moved into town 👋`);
  return code;
}

// ---------- Server side of each action (given the state *before* the action) ----------

export async function collect(before: Town, me: Player, now: number) {
  let got: Delta = {};
  for (const id of BUILDINGS) {
    const p = pendingProduction(before.buildings[id], id, now);
    if (!Object.keys(p).length) continue;
    if (DEMO) { got = sumDelta(got, p); continue; }
    const rows = check(await sb.from('buildings').update({ last_collected: iso(now) })
      .eq('town_code', before.code).eq('id', id).eq('last_collected', rawCollected.get(`${before.code}:${id}`)!).select('id'));
    if (rows.length) got = sumDelta(got, p);
  }
  await addRes(before.code, got);
  if (Object.keys(got).length) await log(before.code, `${me.name} collected ${fmtDelta(got)}`);
}

export async function startUpgrade(before: Town, me: Player, id: BuildingId, now: number) {
  const b = before.buildings[id];
  const cost = upgradeCost(id, b.level);
  await addRes(before.code, negate(cost));
  if (DEMO) return;
  const rows = check(await sb.from('buildings')
    .update({ level: b.level + 1, ready_at: iso(now + buildDurationMs(id, b.level)), last_collected: iso(now) })
    .eq('town_code', before.code).eq('id', id).eq('level', b.level).select('id'));
  if (!rows.length) {
    await addRes(before.code, cost); // someone else started it first: refund
    throw new Error('Someone else just started that upgrade');
  }
  await addRes(before.code, pendingProduction(b, id, now));
  const what = b.level === 0 ? `started building the ${BUILDING_DEFS[id].name}` : `started upgrading the ${BUILDING_DEFS[id].name} to lv ${b.level + 1}`;
  await log(before.code, `${me.name} ${what} 🏗️`);
}

export async function applyRun(before: Town, me: Player, skill: Skill, r: RunResult, mentorMult: number) {
  await addRes(before.code, sumDelta(r.gain, negate(r.cost)));
  const lvl = levelFromXp(me.xp[skill]);
  const next = { ...me, xp: { ...me.xp, [skill]: me.xp[skill] + Math.floor(r.xp * mentorMult) } };
  await setXp(before.code, next);
  const nl = levelFromXp(next.xp[skill]);
  if (nl > lvl) await log(before.code, `${me.name} reached ${SKILL_ICON[skill]} ${skill} level ${nl} 🎉`);
}

export async function upgradeTool(before: Town, me: Player, key: Skill | PerkId, cost: Delta) {
  await addRes(before.code, negate(cost));
  const next = { ...me, tools: { ...me.tools, [key]: me.tools[key] + 1 } };
  await setXp(before.code, next);
  const name = key in PERK_DEFS ? PERK_DEFS[key as PerkId].name : TOOL_NAMES[key as Skill];
  await log(before.code, `${me.name} upgraded their ${name} to lv ${next.tools[key]}`);
}

/** Farm: write a tile if nobody changed it since `oldRev`. Pays `cost` first, refunds on conflict. */
export async function writeTile(code: string, tile: FarmTile, oldRev: number, cost: Delta = {}) {
  await addRes(code, negate(cost));
  if (DEMO) return;
  const rows = check(await sb.from('farm_tiles').update({ state: tile.state, rev: tile.rev })
    .eq('town_code', code).eq('idx', tile.idx).eq('rev', oldRev).select('idx'));
  if (!rows.length) {
    await addRes(code, cost);
    throw new Error('Someone else just worked that tile');
  }
}

export async function harvestTile(before: Town, me: Player, tile: FarmTile, oldRev: number, r: RunResult) {
  await writeTile(before.code, tile, oldRev);
  await applyRun(before, me, 'farming', r, 1);
}

const KEY_TOWN = 'kinstead.town';
export const loadTownCode = () => localStorage.getItem(KEY_TOWN);
export const saveTownCode = (c: string | null) => (c ? localStorage.setItem(KEY_TOWN, c) : localStorage.removeItem(KEY_TOWN));
