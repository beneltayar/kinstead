// Item catalog: equipment (stats), consumables, seeds, materials. Items are personal (bag) or
// in the Town Hall storage. Resources (wheat, ore…) are not items.
import type { Modifier } from '../../core/stats.ts';
import type { SeedId } from '../farm/defs.ts';
import type { BuildingId } from '../town/buildings.ts';

export type ItemKind = 'equipment' | 'consumable' | 'seed' | 'material';
export type Slot = 'pickaxe' | 'hoe' | 'boots' | 'can';
export const SLOTS: Slot[] = ['pickaxe', 'hoe', 'boots', 'can'];

export interface ItemDef {
  id: string;
  name: string;
  icon: string;
  kind: ItemKind;
  blurb: string;
  stack: number; // per bag slot
  slot?: Slot;
  level?: number;
  mods?: Omit<Modifier, 'source'>[];
  seed?: SeedId;
  /** Consumable effects. */
  use?: { energy?: number; boost?: { mods: Omit<Modifier, 'source'>[]; ms: number } };
}

export const EQUIP_MAX = 6;
const EQUIP: Record<Slot, { name: string; icon: string; mods: (n: number) => Omit<Modifier, 'source'>[]; blurb: string }> = {
  pickaxe: { name: 'Pickaxe', icon: '⛏️', blurb: 'Harder hits and more ore', mods: (n) => [{ stat: 'pickPower', add: 0.5 * n }, { stat: 'yield.mining', mult: 1 + 0.15 * n }] },
  hoe: { name: 'Hoe', icon: '🪓', blurb: 'Clears tougher land, bigger harvests', mods: (n) => [{ stat: 'hoe', add: n }, { stat: 'yield.farming', mult: 1 + 0.15 * n }] },
  boots: { name: 'Boots', icon: '🥾', blurb: 'Faster steps in the mine', mods: (n) => [{ stat: 'moveMs', mult: 0.92 ** n }] },
  can: { name: 'Watering can', icon: '🪣', blurb: 'Watered soil stays wet longer', mods: (n) => [{ stat: 'wateringMs', mult: 1.3 ** n }] },
};
const TIER_NAMES = ['', 'Copper', 'Iron', 'Steel', 'Gold', 'Mithril', 'Star'];

const BASE: ItemDef[] = [
  { id: 'wood', name: 'Wood', icon: '🪵', kind: 'material', stack: 50, blurb: 'Handles and frames' },
  { id: 'fiber', name: 'Fiber', icon: '🧵', kind: 'material', stack: 50, blurb: 'Straps, boots, snacks' },
  { id: 'nugget', name: 'Ore nugget', icon: '🔶', kind: 'material', stack: 50, blurb: 'Rich ore for good tools (mine chests)' },
  { id: 'shard', name: 'Gem shard', icon: '💠', kind: 'material', stack: 50, blurb: 'Rare; for fine work (mine chests)' },
  { id: 'snack', name: 'Miner snack', icon: '🥪', kind: 'consumable', stack: 10, blurb: '+40 energy in the mine', use: { energy: 40 } },
  { id: 'brew', name: 'Focus brew', icon: '☕', kind: 'consumable', stack: 10, blurb: '+50% xp in every skill for 30 minutes',
    use: { boost: { mods: (['mining', 'farming', 'smelting', 'grinding', 'blacksmithing', 'cooking'] as const).map((s) => ({ stat: `xp.${s}` as const, mult: 1.5 })), ms: 30 * 60_000 } } },
  { id: 'seed:wheat', name: 'Wheat seeds', icon: '🌾', kind: 'seed', seed: 'wheat', stack: 50, blurb: 'Plant on good soil' },
  { id: 'seed:barley', name: 'Barley seeds', icon: '🌿', kind: 'seed', seed: 'barley', stack: 50, blurb: 'Plant on rich soil' },
  { id: 'seed:golden', name: 'Golden seeds', icon: '✨', kind: 'seed', seed: 'golden', stack: 50, blurb: 'Plant on loamy soil' },
];

export const ITEMS: Record<string, ItemDef> = Object.fromEntries([
  ...BASE.map((d) => [d.id, d]),
  ...Object.entries(EQUIP).flatMap(([slot, e]) => Array.from({ length: EQUIP_MAX }, (_, i) => {
    const n = i + 1;
    const d: ItemDef = { id: `${slot}:${n}`, name: `${TIER_NAMES[n]} ${e.name.toLowerCase()}`, icon: e.icon, kind: 'equipment', slot: slot as Slot, level: n, mods: e.mods(n), stack: 1, blurb: e.blurb };
    return [d.id, d];
  })),
]);
export const item = (id: string): ItemDef => ITEMS[id] ?? { id, name: id, icon: '❔', kind: 'material', stack: 50, blurb: '' };
export const seedItem = (s: SeedId) => `seed:${s}`;
export type Items = Record<string, number>;

// ---------- Crafting (workbench in the Town Hall) ----------

export interface Craft { out: string; items: Items; wages: number; needs?: { building: BuildingId; level: number } }
const equipRecipe = (slot: Slot, n: number): Craft => {
  const mat: Record<Slot, Items> = {
    pickaxe: { wood: 2 * n, nugget: 2 * (n - 1) },
    hoe: { wood: 2 * n, fiber: 2 * n, nugget: n - 1 },
    boots: { fiber: 3 * n, nugget: n - 1 },
    can: { wood: n, nugget: 2 * n },
  };
  const items = Object.fromEntries(Object.entries(mat[slot]).filter(([, v]) => v > 0));
  if (n >= 4) items.shard = n - 3;
  return { out: `${slot}:${n}`, items, wages: 10 * 2 ** (n - 1), needs: n >= 3 ? { building: 'forge', level: n - 2 } : undefined };
};
export const CRAFTS: Craft[] = [
  ...(['pickaxe', 'hoe', 'boots', 'can'] as Slot[]).flatMap((s) => Array.from({ length: EQUIP_MAX }, (_, i) => equipRecipe(s, i + 1))),
  { out: 'snack', items: { fiber: 2 }, wages: 2 },
  { out: 'brew', items: { fiber: 2, shard: 1 }, wages: 15, needs: { building: 'kitchen', level: 1 } },
];

// ---------- Market ----------

/** Seeds and supplies for the town (🪙 coins), gear materials for you (💰 wages). */
export const MARKET_BUY: { id: string; coins?: number; wages?: number; townhall?: number }[] = [
  { id: 'seed:wheat', coins: 3 },
  { id: 'seed:barley', coins: 12 },
  { id: 'seed:golden', coins: 45, townhall: 3 },
  { id: 'wood', wages: 6 },
  { id: 'fiber', wages: 5 },
  { id: 'snack', wages: 12 },
];
/** Coins the town gets per unit sold. */
export const SELL_PRICE = { stone: 0.04, ore: 0.1, wheat: 0.08, gems: 3, bars: 0.6, flour: 0.4, gear: 2, meals: 1.5 } as const;

// ---------- Drops ----------

/** Weighted loot tables. */
export const FORAGE_LOOT: [string, number][] = [['wood', 40], ['fiber', 30], ['seed:wheat', 22], ['seed:barley', 6], ['snack', 2]];
export const CHEST_LOOT: [string, number][] = [['nugget', 45], ['shard', 15], ['wood', 15], ['snack', 15], ['seed:golden', 10]];
export function pickLoot(table: [string, number][], r01: number) {
  const total = table.reduce((a, [, w]) => a + w, 0);
  let x = r01 * total;
  for (const [id, w] of table) if ((x -= w) < 0) return id;
  return table[table.length - 1][0];
}
