// Stats engine: every gameplay number a player has comes from here.
// Sources (tools, perks, skill levels, mentoring, later equipment and boosts) contribute modifiers;
// game code reads stats(), never the sources. To add a new source, add a provider.
import { SKILLS, bestMentor, levelFromXp, toolBonus, type Skill } from './skills.ts';
import type { Player, Town } from './town.ts';
import { perkLevel } from './perks.ts';

type SkillStat = `yield.${Skill}` | `xp.${Skill}`;
export type StatId = 'swingMs' | 'moveMs' | 'pickPower' | 'maxEnergy' | 'wateringMs' | SkillStat;

interface StatDef { base: number; min?: number; max?: number; round?: boolean }
export const STAT_DEFS: Record<StatId, StatDef> = {
  swingMs: { base: 700, min: 90, round: true },
  moveMs: { base: 400, min: 70, round: true },
  pickPower: { base: 0.5 },
  maxEnergy: { base: 100 },
  wateringMs: { base: 60_000, max: 3_600_000, round: true },
  ...(Object.fromEntries(SKILLS.flatMap((s) => [[`yield.${s}`, { base: 1 }], [`xp.${s}`, { base: 1 }]])) as Record<SkillStat, StatDef>),
};

/** `add` is applied before all `mult`s. `source` is shown in tooltips/breakdowns. */
export interface Modifier { stat: StatId; add?: number; mult?: number; source: string }
export type StatProvider = (ctx: { town: Town; player: Player; now: number }) => Modifier[];

const tools: StatProvider = ({ player }) => [
  { stat: 'pickPower', add: 0.5 * player.tools.mining, source: 'Pickaxe' },
  ...SKILLS.map((s): Modifier => ({ stat: `yield.${s}`, mult: toolBonus(player.tools[s]), source: 'Tool' })),
];
const perks: StatProvider = ({ player }) => [
  { stat: 'swingMs', mult: 0.8 ** perkLevel('swing', player), source: 'Swing speed' },
  { stat: 'moveMs', mult: 0.8 ** perkLevel('stride', player), source: 'Footwork' },
  { stat: 'wateringMs', mult: 1.5 ** perkLevel('can', player), source: 'Watering' },
];
const skillLevels: StatProvider = ({ player }) => [
  { stat: 'maxEnergy', add: 5 * (levelFromXp(player.xp.mining) - 1), source: 'Mining level' },
];
const mentoring: StatProvider = ({ town, player }) =>
  SKILLS.map((s): Modifier => ({ stat: `xp.${s}`, mult: bestMentor(town, player.id, s).mult, source: 'Mentor' }));

/** Registered sources. Equipment, boosts etc. add their provider here. */
export const STAT_PROVIDERS: StatProvider[] = [tools, perks, skillLevels, mentoring];

export type Stats = Record<StatId, number>;

export function modifiers(town: Town, playerId: string, now: number): Modifier[] {
  const player = town.players.find((p) => p.id === playerId);
  if (!player) return [];
  return STAT_PROVIDERS.flatMap((p) => p({ town, player, now }));
}

export function stats(town: Town, playerId: string, now: number): Stats {
  const mods = modifiers(town, playerId, now);
  const out = {} as Stats;
  for (const [id, def] of Object.entries(STAT_DEFS) as [StatId, StatDef][]) {
    let v = def.base;
    for (const m of mods) if (m.stat === id && m.add) v += m.add;
    for (const m of mods) if (m.stat === id && m.mult !== undefined) v *= m.mult;
    if (def.min !== undefined) v = Math.max(def.min, v);
    if (def.max !== undefined) v = Math.min(def.max, v);
    out[id] = def.round ? Math.round(v) : v;
  }
  return out;
}
