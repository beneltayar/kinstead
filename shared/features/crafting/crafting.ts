// Converter mini-games: recipes and their results.
import type { Delta, Resource, Resources } from '../../core/resources.ts';
import { TIERS, type RunResult, type Skill } from '../../core/skills.ts';

export interface Recipe { input: Delta; output: Delta }
export const RECIPES: Partial<Record<Skill, Recipe>> = {
  smelting: { input: { ore: 2 }, output: { bars: 1 } },
  grinding: { input: { wheat: 2 }, output: { flour: 1 } },
  blacksmithing: { input: { bars: 2 }, output: { gear: 1 } },
  cooking: { input: { flour: 1, wheat: 1 }, output: { meals: 1 } },
};
export function maxCrafts(res: Resources, recipe: Recipe) {
  return Math.min(...Object.entries(recipe.input).map(([r, v]) => Math.floor(res[r as Resource] / v!)));
}

/** Successful crafts → result, with tier and tool bonuses on output. */
export function craftResult(skill: Skill, tierIdx: number, successes: number, yieldMult: number): RunResult {
  const recipe = RECIPES[skill]!;
  const tier = TIERS[tierIdx];
  const cost: Delta = {};
  for (const [r, v] of Object.entries(recipe.input)) cost[r as Resource] = v! * successes;
  const gain: Delta = {};
  for (const [r, v] of Object.entries(recipe.output))
    gain[r as Resource] = Math.floor(v! * successes * tier.rewardMult * yieldMult);
  return { gain, cost, xp: Math.floor(successes * 6 * tier.xpMult) };
}
