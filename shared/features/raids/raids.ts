// Raids: a weekly mine boss the whole town wears down, asynchronously. Every point of mining xp
// you bank on a dive is a hit. Beat it before the week ends and the town gets a reward; if not,
// it just leaves (cozy: no penalty). One shared entity per week (kind 'raid').
import { addDelta, scaleDelta, type Delta } from '../../core/resources.ts';
import { clone, type Town } from '../../core/town.ts';

const DAY = 86_400_000;
const WEEK = 7 * DAY;
/** Weeks start on Monday (UTC): 1970-01-01 was a Thursday. */
export const raidWeek = (now: number) => Math.floor((now - 4 * DAY) / WEEK);
export const raidEndsAt = (now: number) => (raidWeek(now) + 1) * WEEK + 4 * DAY;

export const HP_PER_MEMBER = 400; // ≈ one dive a day each for a week
export const REWARD_PER_MEMBER: Delta = { coins: 300, gems: 20 };
export const BOSSES = [
  { name: 'Rock troll', icon: '🧌' },
  { name: 'Cave wyrm', icon: '🐉' },
  { name: 'Iron golem', icon: '🗿' },
  { name: 'Giant mole', icon: '🦔' },
] as const;

export interface RaidState { dmg: Record<string, number>; doneAt?: number; rev: number }
export const bossOf = (now: number) => BOSSES[raidWeek(now) % BOSSES.length];
export const raidHp = (t: Town) => HP_PER_MEMBER * Math.max(1, t.players.length);
export const raidReward = (t: Town) => scaleDelta(REWARD_PER_MEMBER, Math.max(1, t.players.length));
export const raidOf = (t: Town, now: number): RaidState => t.raids?.[String(raidWeek(now))] ?? { dmg: {}, rev: 0 };
export const raidDamage = (r: RaidState) => Object.values(r.dmg).reduce((a, b) => a + b, 0);

/** Hit this week's boss for `dmg`; the last hit pays the town's reward. */
export function hitRaid(town: Town, meId: string, dmg: number, now: number): Town {
  const prev = raidOf(town, now);
  if (dmg <= 0 || prev.doneAt) return town;
  const t = clone(town);
  const r: RaidState = { ...prev, dmg: { ...prev.dmg, [meId]: (prev.dmg[meId] ?? 0) + dmg } };
  if (raidDamage(r) >= raidHp(t)) {
    r.doneAt = now;
    addDelta(t.resources, raidReward(t));
  }
  t.raids = { ...t.raids, [String(raidWeek(now))]: r };
  return t;
}
