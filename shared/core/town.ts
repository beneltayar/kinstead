// Town and player state, plus helpers for pure actions.
import { addDelta, canAfford, type Delta, type Resources } from './resources.ts';
import { SKILLS, type Skill } from './skills.ts';
import type { Building, BuildingId } from '../features/town/buildings.ts';
import type { FarmTile } from '../features/farm/defs.ts';

export interface Player {
  id: string;
  name: string;
  xp: Record<Skill, number>;
  tools: Record<Skill, number>; // personal tool level per skill
  /** Per-feature personal data (equipment, boosts, inventory…), keyed by feature id. */
  state: Record<string, unknown>;
}
export interface FeedEntry { t: number; text: string }

export interface Town {
  code: string;
  name: string;
  createdAt: number;
  resources: Resources;
  buildings: Record<BuildingId, Building>;
  farm: FarmTile[];
  players: Player[];
  feed: FeedEntry[];
  /** Town Hall storage: shared items anyone can take (seeds here are used when planting). */
  storage?: { items: Record<string, number>; rev: number };
  /** Forage spots taken, per 2-hour window. */
  forage?: Record<string, { taken: number[]; rev: number }>;
  /** Town projects in progress / finished. */
  projects?: Partial<Record<string, { given: Record<string, number>; by: Record<string, number>; doneAt?: number; rev: number }>>;
  /** Weekly mine boss, keyed by week number. */
  raids?: Record<string, { dmg: Record<string, number>; doneAt?: number; rev: number }>;
}

const zeroSkills = () => Object.fromEntries(SKILLS.map((s) => [s, 0])) as Record<Skill, number>;
export function normalizePlayer(id: string, name: string, xp: object, tools: object, state: Record<string, unknown> = {}): Player {
  return { id, name, xp: { ...zeroSkills(), ...xp }, tools: { ...zeroSkills(), ...tools }, state };
}

export function clone(t: Town): Town { return structuredClone(t); }
export function pay(t: Town, d: Delta) {
  if (!canAfford(t.resources, d)) throw new Error('Not enough resources');
  addDelta(t.resources, d, -1);
}
