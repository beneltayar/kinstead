// Town projects: big shared goals that take days. Everyone chips in resources, coins and items;
// finishing one gives the whole town a permanent bonus and changes the map.
import type { Modifier } from '../../core/stats.ts';
import { RES_ICON, type Resource } from '../../core/resources.ts';
import { clone, type Town } from '../../core/town.ts';
import { effLevel } from '../town/buildings.ts';
import { item } from '../items/defs.ts';
import { invMut, removeItems } from '../items/inventory.ts';

export type ProjectId = 'well' | 'lanterns' | 'exchange' | 'statue' | 'bridge' | 'gardens' | 'clock' | 'fireworks' | 'rail' | 'observatory' | 'academy';
export interface ProjectDef {
  name: string; icon: string; townhall: number; blurb: string; reward: string;
  /** Needs: resources (incl. coins) from the town, or items (from a contributor's bag). */
  needs: Record<string, number>;
  mods?: Omit<Modifier, 'source'>[];
}
export const PROJECTS: Record<ProjectId, ProjectDef> = {
  well: { name: 'Village well', icon: '⛲', townhall: 2, blurb: 'Fresh water for the fields.', reward: 'Watering lasts 25% longer for everyone',
    needs: { stone: 600, ore: 150, coins: 150, wood: 10 }, mods: [{ stat: 'wateringMs', mult: 1.25 }] },
  lanterns: { name: "Miners' lanterns", icon: '🏮', townhall: 2, blurb: 'Light the shafts so miners breathe easier.', reward: '+15 max energy underground for everyone',
    needs: { ore: 300, bars: 40, coins: 300, nugget: 6 }, mods: [{ stat: 'maxEnergy', add: 15 }] },
  exchange: { name: 'Seed exchange', icon: '🌻', townhall: 3, blurb: 'Farmers trade their best seeds.', reward: 'Harvests return a seed 90% of the time (was 70%)',
    needs: { wheat: 1500, coins: 1000, fiber: 20 } },
  statue: { name: 'Founders statue', icon: '🗿', townhall: 4, blurb: 'A monument to everyone who built the town.', reward: '+10% xp in every skill for everyone',
    needs: { stone: 4000, bars: 300, gear: 100, coins: 4000, shard: 10 },
    mods: (['mining', 'farming', 'smelting', 'grinding', 'blacksmithing', 'cooking'] as const).map((s) => ({ stat: `xp.${s}` as const, mult: 1.1 })) },
  bridge: { name: 'Great bridge', icon: '🌉', townhall: 5, blurb: 'Open the road to the world.', reward: '+15% yield in every skill for everyone',
    needs: { stone: 12000, bars: 800, gear: 400, meals: 300, coins: 15000, shard: 25 },
    mods: (['mining', 'farming', 'smelting', 'grinding', 'blacksmithing', 'cooking'] as const).map((s) => ({ stat: `yield.${s}` as const, mult: 1.15 })) },
  // decorations: pure pride (and the late-game coin sink)
  gardens: { name: 'Flower gardens', icon: '🌷', townhall: 5, blurb: 'Colour along every path.', reward: 'A prettier town (decoration)',
    needs: { coins: 10000, wheat: 5000, fiber: 30 } },
  clock: { name: 'Clock tower', icon: '🕰️', townhall: 5, blurb: 'Everyone on time, finally.', reward: 'A landmark (decoration)',
    needs: { coins: 25000, stone: 20000, gear: 300 } },
  fireworks: { name: 'Founders festival', icon: '🎆', townhall: 5, blurb: 'A night to remember.', reward: 'Fireworks over the town (decoration)',
    needs: { coins: 50000, meals: 500, gems: 1000 } },
  // endgame: big shared goals with permanent bonuses, after Town Hall 5
  rail: { name: 'Mine railway', icon: '🛤️', townhall: 5, blurb: 'Carts on rails, all the way down.', reward: 'Pickaxes swing 15% faster for everyone',
    needs: { bars: 2000, gear: 800, stone: 40000, coins: 60000 }, mods: [{ stat: 'swingMs', mult: 0.85 }] },
  observatory: { name: 'Observatory', icon: '🔭', townhall: 5, blurb: 'Read the stars, breathe deep.', reward: '+25 max energy underground for everyone',
    needs: { gems: 3000, shard: 40, nugget: 40, coins: 80000 }, mods: [{ stat: 'maxEnergy', add: 25 }] },
  academy: { name: 'Town academy', icon: '🎓', townhall: 5, blurb: 'Everyone teaches what they know.', reward: '+15% xp in every skill for everyone',
    needs: { meals: 1500, flour: 3000, gear: 1000, coins: 120000 },
    mods: (['mining', 'farming', 'smelting', 'grinding', 'blacksmithing', 'cooking'] as const).map((s) => ({ stat: `xp.${s}` as const, mult: 1.15 })) },
};
export const PROJECT_IDS = Object.keys(PROJECTS) as ProjectId[];

export interface ProjectState { given: Record<string, number>; by: Record<string, number>; doneAt?: number; rev: number }
export const projectOf = (t: Town, id: ProjectId): ProjectState => t.projects?.[id] ?? { given: {}, by: {}, rev: 0 };
export const isDone = (t: Town, id: ProjectId) => !!projectOf(t, id).doneAt;
export const isResource = (k: string): k is Resource => k in RES_ICON;
export const needIcon = (k: string) => (isResource(k) ? RES_ICON[k] : item(k).icon);
/** Overall progress 0..1 (each need weighted equally). */
export function projectProgress(t: Town, id: ProjectId) {
  const p = projectOf(t, id);
  const needs = Object.entries(PROJECTS[id].needs);
  return needs.reduce((a, [k, n]) => a + Math.min(1, (p.given[k] ?? 0) / n), 0) / needs.length;
}
/** Contribution points: share of the total, by need, so a wood and 600 stone count fairly. */
const points = (id: ProjectId, k: string, n: number) => (n / PROJECTS[id].needs[k]) * 100;

/** Town bonuses from finished projects (a stats provider). */
export const projectMods = (t: Town): Modifier[] =>
  PROJECT_IDS.filter((id) => isDone(t, id)).flatMap((id) => (PROJECTS[id].mods ?? []).map((m) => ({ ...m, source: PROJECTS[id].name })));

export const projectActions = {
  /** Give up to `n` of one need (resources from the town, items from your bag). */
  contribute(town: Town, meId: string, id: ProjectId, key: string, n: number, now: number): Town {
    const t = clone(town);
    const def = PROJECTS[id];
    if (effLevel(t.buildings.townhall, now) < def.townhall) throw new Error(`Needs Town Hall ${def.townhall}`);
    const p = structuredClone(projectOf(t, id));
    if (p.doneAt) throw new Error('Already finished');
    const left = (def.needs[key] ?? 0) - (p.given[key] ?? 0);
    const give = Math.min(n, left);
    if (give <= 0) throw new Error('That part is done');
    if (isResource(key)) {
      if (t.resources[key] < give) throw new Error('Not enough in the town');
      t.resources[key] -= give;
    } else {
      removeItems(invMut(t.players.find((x) => x.id === meId)!).bag, { [key]: give });
    }
    p.given[key] = (p.given[key] ?? 0) + give;
    p.by[meId] = (p.by[meId] ?? 0) + points(id, key, give);
    if (Object.entries(def.needs).every(([k, v]) => (p.given[k] ?? 0) >= v)) p.doneAt = now;
    t.projects = { ...t.projects, [id]: p };
    return t;
  },
};
