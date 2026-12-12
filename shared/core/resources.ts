// Resources and resource deltas (costs, gains).
// ---------- Resources ----------

export const RESOURCES = ['coins', 'stone', 'ore', 'gems', 'wheat', 'bars', 'flour', 'gear', 'meals'] as const;
export type Resource = (typeof RESOURCES)[number];
export type Resources = Record<Resource, number>;
export type Delta = Partial<Resources>;

export const RES_ICON: Record<Resource, string> = {
  coins: '🪙', stone: '🪨', ore: '🟠', gems: '💎', wheat: '🌾', bars: '🧱', flour: '🥣', gear: '⚙️', meals: '🍲',
};

export const emptyResources = (): Resources =>
  Object.fromEntries(RESOURCES.map((r) => [r, 0])) as Resources;

export function addDelta(res: Resources, d: Delta, sign = 1) {
  for (const [k, v] of Object.entries(d)) res[k as Resource] += sign * (v ?? 0);
}
export const scaleDelta = (d: Delta, k: number): Delta =>
  Object.fromEntries(Object.entries(d).filter(() => k).map(([r, v]) => [r, (v ?? 0) * k]));
export const negate = (d: Delta): Delta => scaleDelta(d, -1);
export const sumDelta = (...ds: Delta[]): Delta => {
  const out: Delta = {};
  for (const d of ds) for (const [k, v] of Object.entries(d)) out[k as Resource] = (out[k as Resource] ?? 0) + (v ?? 0);
  return out;
};
export const canAfford = (have: Resources, cost: Delta) =>
  Object.entries(cost).every(([r, v]) => have[r as Resource] >= (v ?? 0));
/** What's still missing to pay `cost` (only the short resources). */
export const missing = (have: Resources, cost: Delta): Delta =>
  Object.fromEntries(Object.entries(cost).map(([r, v]) => [r, Math.max(0, (v ?? 0) - have[r as Resource])]).filter(([, v]) => v));
export const fmtDelta = (d: Delta, sign = '') =>
  Object.entries(d).filter(([, v]) => v).map(([r, v]) => `${sign}${v}${RES_ICON[r as Resource]}`).join(' ');
