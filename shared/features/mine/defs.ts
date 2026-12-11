// Mining balance: pickaxe, depth, energy, cooldowns.
/** How deep the shared mine goes (rows below the surface) — upgrade the Mine building to dig deeper. */
export const mineDepth = (mineLevel: number) => 12 + 14 * mineLevel;
// Energy (oxygen): drains slowly over time and with every step/swing, faster the deeper you are.
// Run out underground and you pass out, losing everything you haven't deposited at the surface.
export const depthDrain = (depthRows: number) => 1 + depthRows / 12; // multiplier
export const ENERGY_PER_SECOND = 0.6;
export const ENERGY_PER_STEP = 0.35;
export const ENERGY_PER_SWING = 0.7;
