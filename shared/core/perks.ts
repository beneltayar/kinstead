// Perks: grow with skill XP, no cost.
import { levelFromXp, type Skill } from './skills.ts';
import type { Player } from './town.ts';
import { wateringMs } from '../features/farm/defs.ts';
import { moveCooldownMs, swingCooldownMs } from '../features/mine/defs.ts';
// Perk effect text mirrors the stat formulas in stats.ts (kept as display helpers).

export const PERKS = ['swing', 'stride', 'can', 'forecast', 'clouds'] as const;
export type PerkId = (typeof PERKS)[number];
export const PERK_DEFS: Record<PerkId, { name: string; icon: string; skill: Skill; blurb: string }> = {
  swing: { name: 'Swing speed', icon: '💪', skill: 'mining', blurb: 'Faster pickaxe swings' },
  stride: { name: 'Footwork', icon: '🥾', skill: 'mining', blurb: 'Faster steps in the mine' },
  can: { name: 'Watering', icon: '🚿', skill: 'farming', blurb: 'Watered soil stays wet longer' },
  forecast: { name: 'Weather sense', icon: '🌤️', skill: 'farming', blurb: 'Know when the next rain comes' },
  clouds: { name: 'Cloud reading', icon: '☁️', skill: 'farming', blurb: 'Know when the current rain ends' },
};
/** One-time perks: unlock once, no further levels. */
export const ONE_SHOT_PERKS: PerkId[] = ['forecast', 'clouds'];
/** Human-readable effect of a perk at a level, for the upgrade button. */
export function perkEffect(k: PerkId, lvl: number): string {
  if (k === 'swing') return `${swingCooldownMs(lvl)}ms swings`;
  if (k === 'stride') return `${moveCooldownMs(lvl)}ms steps`;
  if (k === 'forecast') return lvl ? 'see when rain starts' : 'rain start unknown';
  if (k === 'clouds') return lvl ? 'see when rain stops' : 'rain end unknown';
  const sec = wateringMs(lvl) / 1000;
  return sec < 60 ? `${sec}s wet` : sec % 60 ? `${Math.floor(sec / 60)}m ${Math.round(sec % 60)}s wet` : `${sec / 60}m wet`;
}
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
