// Supabase persistence. Game rules live in shared/ (the client is authoritative). Actions are
// pure; persist() saves the difference between the town before and after, generically.
import { createClient, type Session as AuthSession } from '@supabase/supabase-js';
import {
  ENTITY_KINDS, FARM_TILES, RESOURCES, SKILLS, SKILL_ICON, changedEntities, emptyResources, levelFromXp, negate,
  normalizePlayer, type Delta, type EntityRow, type FarmTile, type Town,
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

/** Retry a request that is safe to repeat (flaky phone connections): 3 retries, 1s/2s/4s apart. */
async function retry<R extends { error: { code?: string } | null }>(req: () => PromiseLike<R>): Promise<R> {
  for (let tries = 0; ; tries++) {
    const r = await req();
    if (!r.error || r.error.code || tries >= 3) return r; // a server answer (has a code) won't change: only network failures retry
    await new Promise((ok) => setTimeout(ok, 1000 * 2 ** tries));
  }
}

function check<T>(r: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (r.error) throw new Error(r.error.message);
  return r.data as NonNullable<T>;
}

async function addRes(code: string, d: Delta): Promise<void> {
  if (DEMO) return;
  const delta = Object.fromEntries(Object.entries(d).filter(([, v]) => v));
  if (!Object.keys(delta).length) return;
  // one op id per change: add_res_once applies it at most once, so a lost reply can be retried
  const p_op = crypto.randomUUID();
  const r = await retry(() => sb.rpc('add_res_once', { p_code: code, delta, p_op }));
  const ok = r.error?.code === 'PGRST202' // migration 005 not run yet: the old, non-retryable call
    ? check(await sb.rpc('add_res', { p_code: code, delta }))
    : check(r);
  if (!ok) throw new Error('Not enough resources');
}
export async function log(code: string, text: string) {
  if (DEMO) return;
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

/** Create any entity rows a town doesn't have yet (new content, older towns). */
async function ensureRows(code: string, have: Set<string>) {
  const missing = Object.values(ENTITY_KINDS).flatMap((k) => k.defaults())
    .filter((r) => !have.has(`${r.kind}:${r.key}`))
    .map((r) => ({ town_code: code, kind: r.kind, key: r.key, state: r.state }));
  if (missing.length) check(await sb.from('entities').upsert(missing, { ignoreDuplicates: true }));
  return missing.length > 0;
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
    resources: { ...emptyResources(), coins: 20, stone: 400, ore: 200, wheat: 300, bars: 40, flour: 30, gems: 3 },
    buildings: { townhall: b(3), mine: b(2, 120), farm: b(1), smelter: { level: 1, readyAt: now + 90_000, lastCollected: now }, mill: b(1), market: b(1), forge: b(1), kitchen: b(1) },
    farm: [...Array(FARM_TILES).keys()].map((idx) => ({ idx, rev: 0, state: idx === 1 ? { s: 'growing', seed: 'sprouts', planted: now - 20_000, need: 40_000, grown: 20_000, since: now, w: now + 600_000 } : idx === 2 ? { s: 'growing', seed: 'sprouts', planted: now - 60_000, need: 40_000, grown: 40_000, since: now } : idx === 3 ? { s: 'tilled' } : { s: 'wild' } } as FarmTile)),
    storage: { items: { 'seed:wheat': 4 }, rev: 0 },
    players: [normalizePlayer('me', 'You', { mining: 1400, farming: 300 }, {}, { inv: { bag: { wood: 6, fiber: 4, snack: 2, nugget: 2 }, equip: {}, wages: 60, boosts: [] }, best: { mining: 120, depth: 18 } }), normalizePlayer('gf', 'Partner', { mining: 50, farming: 2000 }, {}, { best: { mining: 150, grinding: 40, depth: 31 }, post: 'farm' })],
    feed: [{ t: now, text: 'Demo mode — nothing is saved' }],
  };
}

export async function getTown(code: string): Promise<Town> {
  if (DEMO) return (demoTown ??= makeDemoTown());
  const [t, m, e, f] = await Promise.all([
    sb.from('towns').select('*').eq('code', code).single(),
    sb.from('members').select('*').eq('town_code', code).order('joined_at'),
    sb.from('entities').select('kind, key, state, rev').eq('town_code', code),
    sb.from('feed').select('t, text').eq('town_code', code).order('t', { ascending: false }).limit(50),
  ]);
  const town = check(t);
  const rows = check(e) as EntityRow[];
  if (await ensureRows(code, new Set(rows.map((r) => `${r.kind}:${r.key}`)))) return getTown(code);

  const out: Town = {
    code,
    name: town.name,
    createdAt: Date.parse(town.created_at),
    resources: { ...emptyResources(), ...town.res },
    buildings: {} as Town['buildings'],
    farm: [],
    players: check(m).map((r) => normalizePlayer(r.user_id, r.name, r.xp, r.tools, r.state ?? {})),
    feed: check(f).map((x) => ({ t: Date.parse(x.t), text: x.text })),
  };
  for (const [kind, k] of Object.entries(ENTITY_KINDS)) k.load(out, rows.filter((r) => r.kind === kind));
  return out;
}

/** Calls onChange whenever anything in the town changes. Returns unsubscribe. */
export function watchTown(code: string, onChange: () => void): () => void {
  if (DEMO) return () => {};
  const ch = sb.channel(`town:${code}`);
  for (const table of ['members', 'entities', 'feed'])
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

// ---------- Generic sync: persist the difference between two towns ----------

/**
 * Save what an action changed (the client already applied it):
 *  1. shared resources via atomic add_res (fails cleanly if the town can't afford it)
 *  2. changed entities via compare-and-set on rev (refunds if the first write conflicts)
 *  3. my own player row (only I write it)
 *  4. feed: level-ups automatically, plus an optional line
 */
export async function persist(before: Town, after: Town, meId: string, feed?: string) {
  if (DEMO) return;
  const code = before.code;
  const delta: Delta = {};
  for (const r of RESOURCES) if (after.resources[r] !== before.resources[r]) delta[r] = after.resources[r] - before.resources[r];
  await addRes(code, delta);

  const changed = changedEntities(before, after);
  for (const [i, { row, prevRev }] of changed.entries()) {
    let done = check(await sb.from('entities').update({ state: row.state, rev: prevRev + 1 })
      .eq('town_code', code).eq('kind', row.kind).eq('key', row.key).eq('rev', prevRev).select('key'));
    if (!done.length && prevRev === 0) {
      // a brand-new entity (e.g. this forage window): create it; a duplicate means someone beat us
      const ins = await sb.from('entities').insert({ town_code: code, kind: row.kind, key: row.key, state: row.state, rev: 1 }).select('key');
      done = ins.error ? [] : (ins.data ?? []);
    }
    if (!done.length) {
      if (i === 0) await addRes(code, negate(delta)); // nothing applied yet: undo the payment
      throw new Error('Someone else just changed that');
    }
  }

  const b = before.players.find((p) => p.id === meId), a = after.players.find((p) => p.id === meId);
  if (a && b && JSON.stringify([a.xp, a.tools, a.state]) !== JSON.stringify([b.xp, b.tools, b.state])) {
    // a plain overwrite, so safe to retry on a flaky phone connection
    check(await retry(() => sb.from('members').update({ xp: a.xp, tools: a.tools, state: a.state }).eq('town_code', code).eq('user_id', meId)));
    for (const s of SKILLS) {
      const l0 = levelFromXp(b.xp[s]), l1 = levelFromXp(a.xp[s]);
      if (l1 > l0) await log(code, `${a.name} reached ${SKILL_ICON[s]} ${s} level ${l1} 🎉`);
    }
  }
  if (feed) await log(code, feed);
}

const KEY_TOWN = 'kinstead.town';
export const loadTownCode = () => localStorage.getItem(KEY_TOWN);
export const saveTownCode = (c: string | null) => (c ? localStorage.setItem(KEY_TOWN, c) : localStorage.removeItem(KEY_TOWN));
