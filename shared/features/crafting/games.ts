// Tuning for each crafting mini-game. The games (client/src/features/crafting) and the pacing simulator
// both read these, so balance changes happen here. Each game keeps its own params shape.
// `perfect` = fraction of the good zone that counts as a perfect hit (worth 2 instead of 1).

export const SMELTING = {
  seconds: 25,
  secsPerBar: 1.4, // time in the zone to finish one bar
  zoneWidth: (tier: number) => 18 - tier * 3,
  perfect: 0.4, // core of the band smelts at 2x speed
};
export const GRINDING = {
  seconds: 20,
  window: (tier: number) => 26 - tier * 5, // degrees either side of top
  speed: (tier: number) => 160 + tier * 60, // deg/s
  perfect: 0.35,
};
export const SMITHING = {
  strikes: 12,
  secsPerStrike: 1.25, // rough time a player takes per strike (sim only)
  zone: (tier: number) => 22 - tier * 4,
  speed: (tier: number) => 0.9 + tier * 0.35,
  perfect: 0.35,
};
export const COOKING = {
  seconds: 30,
  length: (tier: number) => 3 + tier,
  perfectSecsPerItem: 0.6, // finish entry this fast for a double meal
  secsPerMeal: (tier: number) => 1.2 + (3 + tier) * 1.15, // memorize + enter (sim only)
};

/** Best-case attempts and length of one run, for the simulator. */
export const CRAFT_RUN: Record<'smelting' | 'grinding' | 'blacksmithing' | 'cooking', (tier: number) => { attempts: number; secs: number }> = {
  smelting: () => ({ attempts: Math.floor(SMELTING.seconds / SMELTING.secsPerBar), secs: SMELTING.seconds }),
  grinding: (t) => ({ attempts: Math.floor((GRINDING.seconds * GRINDING.speed(t)) / 360), secs: GRINDING.seconds }),
  blacksmithing: () => ({ attempts: SMITHING.strikes, secs: SMITHING.strikes * SMITHING.secsPerStrike }),
  cooking: (t) => ({ attempts: Math.floor(COOKING.seconds / COOKING.secsPerMeal(t)), secs: COOKING.seconds }),
};
