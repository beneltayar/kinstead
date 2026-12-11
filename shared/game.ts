// Public API of the shared rules. Import from here; implementation lives in core/ and features/.
import { progressActions } from './core/progress.ts';
import { buildingActions } from './features/town/buildings.ts';
import { farmActions } from './features/farm/actions.ts';
import { itemActions } from './features/items/actions.ts';
import { projectActions } from './features/projects/projects.ts';

export * from './core/resources.ts';
export * from './core/skills.ts';
export * from './core/town.ts';
export * from './core/perks.ts';
export * from './core/stats.ts';
export * from './core/progress.ts';
export * from './features/town/buildings.ts';
export * from './features/crafting/crafting.ts';
export * from './features/crafting/games.ts';
export * from './features/farm/defs.ts';
export * from './features/farm/weather.ts';
export * from './features/farm/actions.ts';
export * from './features/mine/defs.ts';
export { VEIN_SIZE, dailyVein } from './features/mine/engine.ts';
export * from './registry.ts';
export * from './core/rng.ts';
export * from './features/items/defs.ts';
export * from './features/items/inventory.ts';
export * from './features/items/actions.ts';
export * from './features/projects/projects.ts';
export * from './features/raids/raids.ts';
export * from './features/goals.ts';

export const actions = { ...buildingActions, ...progressActions, ...farmActions, ...itemActions, ...projectActions };
