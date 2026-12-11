// Supabase-backed game API. Game rules run here in the client (friendly game, no anti-cheat);
// the database only stores state. Shared resources change through an atomic add/subtract RPC
// so simultaneous actions never overwrite each other.
import { createClient, type Session as AuthSession } from '@supabase/supabase-js';
import {
  BUILDINGS, BUILDING_DEFS, TOOL_NAMES, levelFromXp, maxBuildingLevel, mentorMultiplier, miniGameReward,
  newPlayer, pendingProduction, toolCost, upgradeCost,
  type BuildingId, type Player, type Resources, type Skill, type Town,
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

/** Raw last_collected strings, for compare-and-set on collect. */
const rawCollected = new Map<string, string>();

type Delta = Partial<Resources>;
const neg = (d: Delta): Delta => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, -(v ?? 0)]));
const sum = (...ds: Delta[]): Delta => {
  const out: Delta = {};
  for (const d of ds) for (const [k, v] of Object.entries(d)) out[k as keyof Resources] = (out[k as keyof Resources] ?? 0) + (v ?? 0);
  return out;
};

async function addResources(code: string, d: Delta): Promise<boolean> {
  return check(await sb.rpc('add_resources', { code, d_ore: d.ore ?? 0, d_crops: d.crops ?? 0, d_iron: d.iron ?? 0 }));
}
async function log(code: string, text: string) {
  check(await sb.from('feed').insert({ town_code: code, text }));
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

export async function getTown(code: string): Promise<Town> {
  const [t, m, b, f] = await Promise.all([
    sb.from('towns').select('*').eq('code', code).single(),
    sb.from('members').select('*').eq('town_code', code).order('joined_at'),
    sb.from('buildings').select('*').eq('town_code', code),
    sb.from('feed').select('t, text').eq('town_code', code).order('t', { ascending: false }).limit(50),
  ]);
  const town = check(t);
  const buildings = {} as Town['buildings'];
  for (const row of check(b)) {
    rawCollected.set(`${code}:${row.id}`, row.last_collected);
    buildings[row.id as BuildingId] = { level: row.level, lastCollected: Date.parse(row.last_collected) };
  }
  return {
    code,
    name: town.name,
    createdAt: Date.parse(town.created_at),
    resources: { ore: Number(town.ore), crops: Number(town.crops), iron: Number(town.iron) },
    buildings,
    players: check(m).map((r): Player => {
      const base = newPlayer(r.user_id, r.name);
      return { ...base, xp: { ...base.xp, ...r.xp }, tools: { ...base.tools, ...r.tools } };
    }),
    feed: check(f).map((e) => ({ t: Date.parse(e.t), text: e.text })),
  };
}

/** Calls onChange whenever anything in the town changes. Returns unsubscribe. */
export function watchTown(code: string, onChange: () => void): () => void {
  const ch = sb.channel(`town:${code}`);
  for (const table of ['members', 'buildings', 'feed'])
    ch.on('postgres_changes', { event: '*', schema: 'kinstead', table, filter: `town_code=eq.${code}` }, onChange);
  ch.on('postgres_changes', { event: '*', schema: 'kinstead', table: 'towns', filter: `code=eq.${code}` }, onChange);
  ch.subscribe();
  return () => void sb.removeChannel(ch);
}

// ---------- Actions ----------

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

export async function collect(town: Town, me: Player): Promise<Delta> {
  const now = new Date();
  let got: Delta = {};
  for (const id of BUILDINGS) {
    const r = BUILDING_DEFS[id].produces;
    const amt = pendingProduction(town.buildings[id], id, now.getTime());
    if (!r || amt <= 0) continue;
    // Compare-and-set so two players can't collect the same production twice.
    const rows = check(await sb.from('buildings').update({ last_collected: now.toISOString() })
      .eq('town_code', town.code).eq('id', id).eq('last_collected', rawCollected.get(`${town.code}:${id}`)!).select('id'));
    if (rows.length) got = sum(got, { [r]: amt });
  }
  if (Object.keys(got).length) {
    await addResources(town.code, got);
    await log(town.code, `${me.name} collected ${Object.entries(got).map(([r, v]) => `${v} ${r}`).join(', ')}`);
  }
  return got;
}

export async function playMiniGame(town: Town, me: Player, skill: Skill, tier: number, score: number, mentorId?: string) {
  const r = miniGameReward(skill, tier, score, me.tools[skill]);
  if (!(await addResources(town.code, sum(r.resources, neg(r.cost))))) throw new Error('Not enough resources');
  const level = levelFromXp(me.xp[skill]);
  const mentor = town.players.find((p) => p.id === mentorId && p.id !== me.id);
  const mentorMult = mentor ? mentorMultiplier(levelFromXp(mentor.xp[skill]), level) : 1;
  const xp = Math.floor(r.xp * mentorMult);
  const newXp = { ...me.xp, [skill]: me.xp[skill] + xp };
  check(await sb.from('members').update({ xp: newXp }).eq('town_code', town.code).eq('user_id', me.id));
  const newLevel = levelFromXp(newXp[skill]);
  if (newLevel > level) await log(town.code, `${me.name} reached ${skill} level ${newLevel} 🎉`);
  return { gained: r.resources, xp, mentorMult };
}

export async function upgradeBuilding(town: Town, me: Player, id: BuildingId) {
  const b = town.buildings[id];
  if (b.level >= maxBuildingLevel(town, id)) throw new Error('Upgrade the Town Hall first');
  const cost = upgradeCost(id, b.level);
  if (!(await addResources(town.code, neg(cost)))) throw new Error('Not enough resources');
  const now = Date.now();
  const rows = check(await sb.from('buildings')
    .update({ level: b.level + 1, last_collected: new Date(now).toISOString() })
    .eq('town_code', town.code).eq('id', id).eq('level', b.level).select('id'));
  if (!rows.length) {
    await addResources(town.code, cost); // someone else upgraded first: refund
    throw new Error('Someone just upgraded it — try again');
  }
  // Bank production made at the old rate.
  const r = BUILDING_DEFS[id].produces;
  const pending = pendingProduction(b, id, now);
  if (r && pending > 0) await addResources(town.code, { [r]: pending });
  await log(town.code, `${me.name} ${b.level === 0 ? 'built' : 'upgraded'} the ${BUILDING_DEFS[id].name} (lv ${b.level + 1}) 🔨`);
}

export async function upgradeTool(town: Town, me: Player, skill: Skill) {
  if (!(await addResources(town.code, neg(toolCost(me.tools[skill]))))) throw new Error('Not enough resources');
  const tools = { ...me.tools, [skill]: me.tools[skill] + 1 };
  check(await sb.from('members').update({ tools }).eq('town_code', town.code).eq('user_id', me.id));
  await log(town.code, `${me.name} upgraded their ${TOOL_NAMES[skill]} to lv ${tools[skill]}`);
}

const KEY_TOWN = 'kinstead.town';
export const loadTownCode = () => localStorage.getItem(KEY_TOWN);
export const saveTownCode = (c: string | null) => (c ? localStorage.setItem(KEY_TOWN, c) : localStorage.removeItem(KEY_TOWN));

// ---------- Optimistic local versions (instant UI; server call runs in the background) ----------

function cloneTown(t: Town): Town {
  return structuredClone(t);
}
function applyDelta(t: Town, d: Delta) {
  for (const [k, v] of Object.entries(d)) t.resources[k as keyof Resources] += v ?? 0;
}
function affordOrThrow(t: Town, d: Delta) {
  for (const [k, v] of Object.entries(d)) if (t.resources[k as keyof Resources] + (v ?? 0) < 0) throw new Error('Not enough resources');
}

export const local = {
  collect(town: Town, now = Date.now()): Town {
    const t = cloneTown(town);
    for (const id of BUILDINGS) {
      const r = BUILDING_DEFS[id].produces;
      const amt = pendingProduction(t.buildings[id], id, now);
      if (!r || amt <= 0) continue;
      t.resources[r] += amt;
      t.buildings[id].lastCollected = now;
    }
    return t;
  },
  playMiniGame(town: Town, meId: string, skill: Skill, tier: number, score: number, mentorId?: string): Town {
    const t = cloneTown(town);
    const me = t.players.find((p) => p.id === meId)!;
    const r = miniGameReward(skill, tier, score, me.tools[skill]);
    const d = sum(r.resources, neg(r.cost));
    affordOrThrow(t, d);
    applyDelta(t, d);
    const mentor = t.players.find((p) => p.id === mentorId && p.id !== meId);
    const mult = mentor ? mentorMultiplier(levelFromXp(mentor.xp[skill]), levelFromXp(me.xp[skill])) : 1;
    me.xp[skill] += Math.floor(r.xp * mult);
    return t;
  },
  upgradeBuilding(town: Town, id: BuildingId, now = Date.now()): Town {
    const t = cloneTown(town);
    const b = t.buildings[id];
    if (b.level >= maxBuildingLevel(t, id)) throw new Error('Upgrade the Town Hall first');
    const cost = neg(upgradeCost(id, b.level));
    affordOrThrow(t, cost);
    applyDelta(t, cost);
    const r = BUILDING_DEFS[id].produces;
    if (r) t.resources[r] += pendingProduction(b, id, now);
    b.level++;
    b.lastCollected = now;
    return t;
  },
  upgradeTool(town: Town, meId: string, skill: Skill): Town {
    const t = cloneTown(town);
    const me = t.players.find((p) => p.id === meId)!;
    const cost = neg(toolCost(me.tools[skill]));
    affordOrThrow(t, cost);
    applyDelta(t, cost);
    me.tools[skill]++;
    return t;
  },
};
