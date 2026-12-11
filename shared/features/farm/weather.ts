// Rain, wetness and crop growth over time.
import { TERRAIN, terrainAt, type TileState } from './defs.ts';

const HOUR = 3_600_000;
function hash01(str: string) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10000) / 10000;
}
/** Rain comes in hour-long spells, the same for everyone in the town (~1 hour in 5). */
export const isRaining = (code: string, t: number) => hash01(`${code}:${Math.floor(t / HOUR)}`) < 0.2;
export function nextWeatherChange(code: string, now: number) {
  const raining = isRaining(code, now);
  let h = Math.floor(now / HOUR) + 1;
  while (isRaining(code, h * HOUR) === raining && h < Math.floor(now / HOUR) + 48) h++;
  return h * HOUR;
}

export const isWet = (st: TileState, now: number, code: string) => !!st.spr || (st.w ?? 0) > now || isRaining(code, now);

/** Wet time between `from` and `to`: sprinkler, watering window, or rain. */
export function wetMs(st: TileState, from: number, to: number, code: string): number {
  if (to <= from) return 0;
  if (st.spr) return to - from;
  let total = 0;
  for (let t = from; t < to;) {
    const end = Math.min(to, (Math.floor(t / HOUR) + 1) * HOUR);
    if (isRaining(code, t)) total += end - t;
    else total += Math.max(0, Math.min(end, st.w ?? 0) - t);
    t = end;
  }
  return total;
}

type Growing = Extract<TileState, { s: 'growing' }>;
export const grownAt = (st: Growing, now: number, code: string) => Math.min(st.need, st.grown + wetMs(st, st.since, now, code));

/** Bank growth up to `now` (call before changing water/sprinkler/need). */
export function settle(st: TileState, now: number, code: string): TileState {
  return st.s === 'growing' ? { ...st, grown: grownAt(st, now, code), since: now } : st;
}

/** Effective view of a tile at `now`: starter plots start tilled; finished work → tilled. */
export function tileView(t: TileState, now: number, idx: number, code: string): TileState & { ripe?: boolean; wet?: boolean; grownNow?: number } {
  const terrain = terrainAt(idx);
  const extras = { w: t.w, spr: t.spr, wet: isWet(t, now, code) };
  if (t.s === 'wild' && terrain === 'plot') return { s: 'tilled', g: 0, ...extras };
  if (t.s === 'tilling' && now >= t.until) return { s: 'tilled', g: TERRAIN[terrain].grade, ...extras };
  if (t.s === 'growing') {
    const legacy = (t as unknown as { until?: number }).until; // pre-watering crops: just ripen
    if (t.need === undefined && legacy) return { ...t, ...extras, ripe: now >= legacy, need: 1, grown: now >= legacy ? 1 : 0, grownNow: now >= legacy ? 1 : 0 };
    const g = grownAt(t, now, code);
    return { ...t, ...extras, grownNow: g, ripe: g >= t.need };
  }
  return { ...t, ...extras };
}
export const soilGrade = (t: TileState) => ('g' in t && t.g !== undefined ? t.g : 0);
