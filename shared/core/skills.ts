// Skills, XP levels, tiers, personal tools, mentoring.
import type { Delta, Resource } from './resources.ts';

// ---------- Skills ----------

export const SKILLS = ['mining', 'farming', 'smelting', 'grinding', 'blacksmithing', 'cooking'] as const;
export type Skill = (typeof SKILLS)[number];

export const SKILL_ICON: Record<Skill, string> = {
  mining: '⛏️', farming: '🌾', smelting: '🔥', grinding: '⚙️', blacksmithing: '🔨', cooking: '🍳',
};
export const TOOL_NAMES: Record<Skill, string> = {
  mining: 'Pickaxe', farming: 'Hoe', smelting: 'Bellows', grinding: 'Millstone', blacksmithing: 'Hammer', cooking: 'Pan',
};

/** Level n requires 50 * (n-1)^2 total xp. */
// XP curve: level n needs XP_BASE * (n-1)^XP_POW total xp.
const XP_BASE = 100, XP_POW = 2.5;
export const xpForLevel = (level: number) => Math.round(XP_BASE * (level - 1) ** XP_POW);
export function levelFromXp(xp: number) {
  let l = Math.floor((Math.max(0, xp) / XP_BASE) ** (1 / XP_POW)) + 1; // estimate, then fix rounding
  while (xp >= xpForLevel(l + 1)) l++;
  while (l > 1 && xp < xpForLevel(l)) l--;
  return l;
}

export interface Tier { name: string; minLevel: number; rewardMult: number; xpMult: number }
export const TIERS: Tier[] = [
  { name: 'Novice', minLevel: 1, rewardMult: 1, xpMult: 1 },
  { name: 'Adept', minLevel: 5, rewardMult: 1.4, xpMult: 1.3 },
  { name: 'Expert', minLevel: 10, rewardMult: 1.9, xpMult: 1.6 },
  { name: 'Master', minLevel: 20, rewardMult: 2.5, xpMult: 2 },
];

export const toolBonus = (toolLevel: number) => 1 + 0.15 * toolLevel;
/**
 * Personal tools are paid with *other* games' goods, so every skill feeds the others:
 * miners buy pickaxes with farm produce, farmers buy hoes with mine output, and so on.
 * Each tool walks up its own currency ladder as it levels.
 */
export const TOOL_CURRENCIES: Record<Skill, [Resource, Resource, Resource]> = {
  mining: ['wheat', 'flour', 'meals'],
  farming: ['stone', 'ore', 'bars'],
  smelting: ['wheat', 'flour', 'meals'],
  grinding: ['stone', 'bars', 'gear'],
  blacksmithing: ['wheat', 'flour', 'meals'],
  cooking: ['ore', 'bars', 'gear'],
};
export function toolCost(skill: Skill, toolLevel: number): Delta {
  const [a, b, c] = TOOL_CURRENCIES[skill];
  if (toolLevel === 0) return { [a]: 10 };
  if (toolLevel === 1) return { [a]: 30 };
  const m = 2.2 ** (toolLevel - 2);
  if (toolLevel < 4) return { [a]: Math.round(60 * m), [b]: Math.round(10 * m) };
  return { [b]: Math.round(25 * m), [c]: Math.round(6 * m) };
}

/** Mentee xp multiplier from level gap. Same level (or lower mentor) = no bonus. */
export function mentorMultiplier(mentorLevel: number, menteeLevel: number): number {
  const gap = mentorLevel - menteeLevel;
  if (gap <= 0) return 1;
  if (gap < 5) return 1.5;
  if (gap < 10) return 2;
  return 2.5;
}

/** Automatic mentoring: the town's best player in a skill mentors everyone below them. */
export function bestMentor(town: { players: { id: string; name: string; xp: Record<Skill, number> }[] }, meId: string, skill: Skill) {
  const me = town.players.find((p) => p.id === meId)!;
  let best: (typeof town.players)[number] | undefined;
  for (const p of town.players) if (p.id !== meId && (!best || p.xp[skill] > best.xp[skill])) best = p;
  const mult = best ? mentorMultiplier(levelFromXp(best.xp[skill]), levelFromXp(me.xp[skill])) : 1;
  return mult > 1 ? { mentor: best!, mult } : { mentor: undefined, mult: 1 };
}

export interface RunResult { gain: Delta; cost: Delta; xp: number }
