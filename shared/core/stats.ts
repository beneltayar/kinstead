// Stats engine: every gameplay number a player has comes from here.
// Sources (tools, perks, skill levels, mentoring, later equipment and boosts) contribute modifiers;
// game code reads stats(), never the sources. To add a new source, add a provider.
import { SKILLS, TOOL_SKILLS, bestMentor, levelFromXp, toolBonus, type Skill } from './skills.ts';
import { item } from '../features/items/defs.ts';
import { inv } from '../features/items/inventory.ts';
import { projectMods } from '../features/projects/projects.ts';
import type { Player, Town } from './town.ts';
import { PERKS, PERK_DEFS, perkLevel, type PerkId } from './perks.ts';

type SkillStat = `yield.${Skill}` | `xp.${Skill}`;
export type StatId = 'swingMs' | 'moveMs' | 'pickPower' | 'maxEnergy' | 'wateringMs' | 'hoe' | SkillStat;

interface StatDef { base: number; min?: number; max?: number; round?: boolean }
export const STAT_DEFS: Record<StatId, StatDef> = {
  swingMs: { base: 700, min: 90, round: true },
  moveMs: { base: 400, min: 70, round: true },
  pickPower: { base: 0.5 },
  maxEnergy: { base: 100 },
  wateringMs: { base: 60_000, max: 3_600_000, round: true },
  hoe: { base: 0 },
  ...(Object.fromEntries(SKILLS.flatMap((s) => [[`yield.${s}`, { base: 1 }], [`xp.${s}`, { base: 1 }]])) as Record<SkillStat, StatDef>),
};

/** `add` is applied before all `mult`s. `source` is shown in tooltips/breakdowns. */
export interface Modifier { stat: StatId; add?: number; mult?: number; source: string }
export type StatProvider = (ctx: { town: Town; player: Player; now: number }) => Modifier[];

const tools: StatProvider = ({ player }) =>
  TOOL_SKILLS.map((s): Modifier => ({ stat: `yield.${s}`, mult: toolBonus(player.tools[s]), source: 'Tool' }));
const equipment: StatProvider = ({ player }) =>
  Object.values(inv(player).equip).flatMap((id) => (item(id!).mods ?? []).map((m) => ({ ...m, source: item(id!).name })));
const boosts: StatProvider = ({ player, now }) =>
  inv(player).boosts.filter((b) => b.until > now).flatMap((b) => (item(b.id).use?.boost?.mods ?? []).map((m) => ({ ...m, source: item(b.id).name })));
const perks: StatProvider = ({ player }) => PERKS.flatMap((k): Modifier[] => {
  const d = PERK_DEFS[k];
  return d.stat && d.mult ? [{ stat: d.stat, mult: d.mult ** perkLevel(k, player), source: d.name }] : [];
});
const skillLevels: StatProvider = ({ player }) => [
  { stat: 'maxEnergy', add: 5 * (levelFromXp(player.xp.mining) - 1), source: 'Mining level' },
];
const mentoring: StatProvider = ({ town, player }) =>
  SKILLS.map((s): Modifier => ({ stat: `xp.${s}`, mult: bestMentor(town, player.id, s).mult, source: 'Mentor' }));

/** Registered sources. Equipment, boosts etc. add their provider here. */
const townProjects: StatProvider = ({ town }) => projectMods(town);

export const STAT_PROVIDERS: StatProvider[] = [tools, equipment, boosts, perks, skillLevels, mentoring, townProjects];

export type Stats = Record<StatId, number>;

export function modifiers(town: Town, playerId: string, now: number): Modifier[] {
  const player = town.players.find((p) => p.id === playerId);
  if (!player) return [];
  return STAT_PROVIDERS.flatMap((p) => p({ town, player, now }));
}

function finish(id: StatId, v: number) {
  const def = STAT_DEFS[id];
  if (def.min !== undefined) v = Math.max(def.min, v);
  if (def.max !== undefined) v = Math.min(def.max, v);
  return def.round ? Math.round(v) : v;
}

const fmtStat = (id: StatId, v: number) => {
  if (id === 'wateringMs') { const s = v / 1000; return s < 60 ? `${s}s wet` : s % 60 ? `${Math.floor(s / 60)}m ${Math.round(s % 60)}s wet` : `${s / 60}m wet`; }
  return `${v}ms ${id === 'swingMs' ? 'swings' : 'steps'}`;
};
/** What a perk gives at a level on its own (base stat × perk), for display. */
export function perkEffect(k: PerkId, lvl: number): string {
  const d = PERK_DEFS[k];
  if (!d.stat || !d.mult) return lvl ? d.blurb : 'locked';
  return fmtStat(d.stat, finish(d.stat, STAT_DEFS[d.stat].base * d.mult ** lvl));
}

export function stats(town: Town, playerId: string, now: number): Stats {
  const mods = modifiers(town, playerId, now);
  const out = {} as Stats;
  for (const [id, def] of Object.entries(STAT_DEFS) as [StatId, StatDef][]) {
    let v = def.base;
    for (const m of mods) if (m.stat === id && m.add) v += m.add;
    for (const m of mods) if (m.stat === id && m.mult !== undefined) v *= m.mult;
    out[id] = finish(id, v);
  }
  return out;
}
