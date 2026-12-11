// Farm data: field layout, terrain, tile states, seeds, watering.
import type { Delta } from '../../core/resources.ts';

export const FARM_COLS = 6;
export const FARM_ROWS = 4;
export const FARM_TILES = FARM_COLS * FARM_ROWS;
/** Usable tiles by farm level. */
export const farmSize = (farmLevel: number) => Math.min(FARM_TILES, 4 + farmLevel * 4);

// Land gets tougher (and better) the further out it is: starter plots are ready to plant,
// forest needs a strong hoe and a long clearing job but gives the richest soil.
export type Terrain = 'plot' | 'grass' | 'rocky' | 'forest';
export interface TerrainDef { name: string; icon: string; grade: number; hoe: number; workMs: number }
export const TERRAIN: Record<Terrain, TerrainDef> = {
  plot: { name: 'Starter plot', icon: '🟫', grade: 0, hoe: 0, workMs: 0 },
  grass: { name: 'Meadow', icon: '🌿', grade: 1, hoe: 0, workMs: 30_000 },
  rocky: { name: 'Rocky ground', icon: '🪨', grade: 2, hoe: 1, workMs: 3 * 60_000 },
  forest: { name: 'Forest', icon: '🌲', grade: 3, hoe: 3, workMs: 12 * 60_000 },
};
export const SOIL_NAMES = ['Poor soil', 'Good soil', 'Rich soil', 'Loamy soil'];
/** Fixed layout: index order is also unlock order as the farm grows. */
export function terrainAt(idx: number): Terrain {
  if (idx < 4) return 'plot';
  if (idx < 12) return 'grass';
  if (idx < 18) return 'rocky';
  return 'forest';
}

/** Kept across a tile's states: w = soil wet until (ms), spr = has a sprinkler. */
export interface TileExtras { w?: number; spr?: boolean }
export type TileState = TileExtras & (
  | { s: 'wild' }
  | { s: 'tilling'; start: number; until: number; by: string }
  | { s: 'tilled'; g?: number }
  // Crops grow only while wet: `grown` ms banked as of `since`, ripe when grown reaches `need`.
  | { s: 'growing'; seed: SeedId; planted: number; need: number; grown: number; since: number; fert?: boolean; g?: number }
);
export interface FarmTile { idx: number; state: TileState; rev: number }

export type SeedId = 'sprouts' | 'wheat' | 'barley' | 'golden';
export interface SeedDef { name: string; minLevel: number; minSoil: number; growMs: number; yield: number; cost: Delta; icon: string }
export const SEEDS: Record<SeedId, SeedDef> = {
  sprouts: { name: 'Sprouts', minLevel: 1, minSoil: 0, growMs: 40_000, yield: 2, cost: {}, icon: '🥬' },
  wheat: { name: 'Wheat', minLevel: 1, minSoil: 1, growMs: 10 * 60_000, yield: 8, cost: {}, icon: '🌾' },
  barley: { name: 'Barley', minLevel: 5, minSoil: 2, growMs: 45 * 60_000, yield: 35, cost: { wheat: 4 }, icon: '🌿' },
  golden: { name: 'Golden wheat', minLevel: 10, minSoil: 3, growMs: 3 * 3_600_000, yield: 140, cost: { wheat: 15, gems: 1 }, icon: '✨' },
};
export const FERTILIZER_LEVEL = 3;
export const FERTILIZER_COST: Delta = { flour: 2 };

/** Time to work a tile: tougher land takes longer; skill and hoe speed it up. */
export const tillMs = (terrain: Terrain, farmingLevel: number, hoe: number) =>
  Math.round(TERRAIN[terrain].workMs / (1 + 0.08 * (farmingLevel - 1) + 0.3 * hoe));
/** Tiles one player can work at once. */
export const workSlots = (farmingLevel: number) => 1 + Math.floor(farmingLevel / 5);

// ---------- Water & weather ----------

/** How long watered soil stays wet, by Watering Can level. */
export const wateringMs = (can: number) => Math.round(Math.min(60, 1.5 ** can) * 60_000); // 1m, 1.5m, 2.25m… capped at 1h
export const SPRINKLER_COST: Delta = { bars: 6, stone: 20 };
export const SPRINKLER_LEVEL = 3; // farming level needed
