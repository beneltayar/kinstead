// Perks: grow with skill XP, no cost.
import { levelFromXp, type Skill } from './skills.ts';
import type { Player } from './town.ts';

export const PERKS = ['swing', 'stride', 'can', 'forecast', 'clouds'] as const;
export type PerkId = (typeof PERKS)[number];
export interface PerkDef {
  name: string; icon: string; skill: Skill; blurb: string;
  /** Stat this perk multiplies by `mult` per perk level (applied in stats.ts). */
  stat?: 'swingMs' | 'moveMs' | 'wateringMs'; mult?: number;
}
export const PERK_DEFS: Record<PerkId, PerkDef> = {
  swing: { name: 'Swing speed', icon: '💪', skill: 'mining', blurb: 'Faster pickaxe swings', stat: 'swingMs', mult: 0.8 },
  stride: { name: 'Footwork', icon: '🥾', skill: 'mining', blurb: 'Faster steps in the mine', stat: 'moveMs', mult: 0.8 },
  can: { name: 'Watering', icon: '🚿', skill: 'farming', blurb: 'Watered soil stays wet longer', stat: 'wateringMs', mult: 1.5 },
  forecast: { name: 'Weather sense', icon: '🌤️', skill: 'farming', blurb: 'Know when the next rain comes' },
  clouds: { name: 'Cloud reading', icon: '☁️', skill: 'farming', blurb: 'Know when the current rain ends' },
};
/** One-time perks: unlock once, no further levels. */
export const ONE_SHOT_PERKS: PerkId[] = ['forecast', 'clouds'];
/** Perks grow with skill level (no cost): one perk level every `every` skill levels, starting at `first`. */
const PERK_PACE: Record<PerkId, { first: number; every: number }> = {
  swing: { first: 2, every: 2 },
  stride: { first: 3, every: 2 },
  can: { first: 2, every: 2 },
  forecast: { first: 4, every: 1e9 },
  clouds: { first: 7, every: 1e9 },
};
export function perkLevel(k: PerkId, p: Player): number {
  const lvl = levelFromXp(p.xp[PERK_DEFS[k].skill]);
  const { first, every } = PERK_PACE[k];
  return lvl < first ? 0 : 1 + Math.floor((lvl - first) / every);
}
/** Skill level at which perk level `lv` is reached (lv 0 = from the start). */
export const perkUnlockLevel = (k: PerkId, lv: number) => (lv <= 0 ? 1 : PERK_PACE[k].first + (lv - 1) * PERK_PACE[k].every);
/** Skill level at which the next perk level arrives. */
export function perkNextAt(k: PerkId, p: Player): number {
  const { first, every } = PERK_PACE[k];
  return first + perkLevel(k, p) * every;
}
