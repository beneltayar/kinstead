// Mining balance: pickaxe, depth, energy, cooldowns.
/** Damage per swing: weak at first (dirt takes 2 hits), each pickaxe level adds half a hit. */
export const pickaxePower = (pick: number) => 0.5 + 0.5 * pick;
/** How deep the shared mine goes (rows below the surface) — upgrade the Mine building to dig deeper. */
export const mineDepth = (mineLevel: number) => 12 + 14 * mineLevel;
// Energy (oxygen): drains slowly over time and with every step/swing, faster the deeper you are.
// Run out underground and you pass out, losing everything you haven't deposited at the surface.
export const mineMaxEnergy = (miningLevel: number) => 100 + 5 * (miningLevel - 1);
export const depthDrain = (depthRows: number) => 1 + depthRows / 12; // multiplier
export const ENERGY_PER_SECOND = 0.6;
export const ENERGY_PER_STEP = 0.35;
export const ENERGY_PER_SWING = 0.7;
export const swingCooldownMs = (lvl: number) => Math.max(90, Math.round(700 * 0.8 ** lvl));
export const moveCooldownMs = (lvl: number) => Math.max(70, Math.round(400 * 0.8 ** lvl));
