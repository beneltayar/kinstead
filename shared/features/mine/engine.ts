// Mine engine: all rules of a mining dive, with no rendering. Used by the game (client) and the
// pacing simulator (headless bot). Time is passed in as `now` (ms) so the simulator can run a
// virtual clock.
import {
  TIERS, ENERGY_PER_SECOND, ENERGY_PER_STEP, ENERGY_PER_SWING, depthDrain, type Delta, type RunResult, type Stats,
} from '../../game.ts';
import { CHEST_LOOT, item, pickLoot } from '../items/defs.ts';
import { hash01 } from '../../core/rng.ts';

export const MINE_W = 14;
export const MINE_H = 90;
export const SURFACE = 3;
export const STATION_X = Math.floor(MINE_W / 2) - 3; // deposit cart on the surface
export const START_X = Math.floor(MINE_W / 2);
const FALL_MS = 80;

/** Gas: a greenish pocket in deep rock — breaking it knocks the wind out of you. */
export enum Tile { Air, Dirt, Stone, Ore, Gem, Wall, Hard, Chest, Gas }
export const GAS_DEPTH = 20;
export const GAS_ENERGY = 25;
export const HP: Record<Tile, number> = { [Tile.Air]: 0, [Tile.Dirt]: 1, [Tile.Stone]: 2, [Tile.Ore]: 3, [Tile.Gem]: 5, [Tile.Wall]: Infinity, [Tile.Hard]: 4, [Tile.Chest]: 2, [Tile.Gas]: 1 };
/** Rare finds: deep ore can hold an ore nugget, deep gems a gem shard — the deeper, the likelier. */
export const DEEP_FIND_DEPTH = 15;
export function deepFind(t: Tile, depth: number, roll: number): string | undefined {
  if (depth < DEEP_FIND_DEPTH) return undefined;
  if (t === Tile.Ore && roll < 0.01 + depth * 0.0002) return 'nugget';
  if (t === Tile.Gem && roll < 0.1 + depth * 0.001) return 'shard';
  return undefined;
}
export const LOOT: Partial<Record<Tile, keyof Delta>> = { [Tile.Stone]: 'stone', [Tile.Hard]: 'stone', [Tile.Ore]: 'ore', [Tile.Gem]: 'gems' };

export function rand(x: number, y: number, s = 0) {
  const n = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453;
  return n - Math.floor(n);
}

/** Each town gets one rich ore vein per day, somewhere the Mine can reach. */
export const VEIN_SIZE = 8;
export const VEIN_ORE_MULT = 2;
export const DAY_MS = 86_400_000;
export const dailyVein = (code: string, now: number, maxDepth: number) =>
  4 + Math.floor(hash01(`${code}:vein:${Math.floor(now / DAY_MS)}`) * Math.max(1, maxDepth - VEIN_SIZE - 4));

export function generate(tier: number, seed: number, maxDepth: number, vein?: number): Tile[][] {
  const floor = Math.min(MINE_H - 1, SURFACE + maxDepth); // bedrock: upgrade the Mine to dig deeper
  const g: Tile[][] = [];
  for (let y = 0; y < MINE_H; y++) {
    const row: Tile[] = [];
    for (let x = 0; x < MINE_W; x++) {
      const d = y - SURFACE + tier * 20; // effective depth
      const r = rand(x, y, seed);
      const veinBoost = vein !== undefined && y - SURFACE >= vein && y - SURFACE < vein + VEIN_SIZE ? VEIN_ORE_MULT : 1;
      let t: Tile;
      if (y < SURFACE) t = Tile.Air;
      else if (x === 0 || x === MINE_W - 1 || y >= floor) t = Tile.Wall;
      else if (y - SURFACE < 3 && tier === 0) t = Tile.Dirt;
      else if (d > 10 && rand(x >> 1, y >> 1, seed + 9) < 0.07) t = Tile.Air; // caves
      else if (d > 6 && rand(x, y, seed + 21) < 0.004 + d * 0.0001) t = Tile.Chest;
      else if (d > GAS_DEPTH && rand(x, y, seed + 33) < 0.01 + d * 0.0004) t = Tile.Gas;
      else if (d > 18 && r < 0.006 + d * 0.0004) t = Tile.Gem;
      else if (r < (Math.min(0.32, 0.07 + d * 0.004) + (rand(x, y, seed + 3) < 0.3 ? 0.08 : 0)) * veinBoost) t = Tile.Ore;
      else if (d > 25 && r > 0.75) t = Tile.Hard;
      else t = d < 4 && r > 0.6 ? Tile.Dirt : Tile.Stone;
      row.push(t);
    }
    g.push(row);
  }
  g[SURFACE][START_X] = Tile.Dirt;
  return g;
}

export interface MineParams {
  tier: number;
  depth: number; // max depth (from shared Mine level)
  /** The player's stats that matter underground (from stats()). */
  stats: Pick<Stats, 'swingMs' | 'moveMs' | 'pickPower' | 'maxEnergy' | 'yield.mining'>;
  seed?: number;
  /** Today's rich vein: top of a VEIN_SIZE-deep band (m) where ore is more common. */
  vein?: number;
  /** Free bag slots (chests can't be picked up when full) and snacks you brought. */
  bagFree?: number;
  snacks?: number;
}

export interface MineRun {
  p: MineParams;
  grid: Tile[][];
  dmg: Map<string, number>;
  ladders: Set<string>;
  px: number; py: number;
  facing: number;
  swingMs: number; moveMs: number;
  nextSwing: number; nextMove: number; nextFall: number;
  energy: number; maxEnergy: number;
  lastT: number;
  carried: Record<string, number>; carriedXp: number; // backpack: lost if you pass out
  carriedItems: Record<string, number>; bankedItems: Record<string, number>; snacksEaten: number; deepest: number;
  banked: Record<string, number>; bankedXp: number; // deposited at the cart: safe
  over: boolean; failed: boolean; lost: Record<string, number>;
  startedAt: number;
}

export function createRun(p: MineParams, now: number): MineRun {
  const maxEnergy = Math.round(p.stats.maxEnergy);
  return {
    p,
    grid: generate(p.tier, p.seed ?? 0, p.depth, p.vein),
    dmg: new Map(), ladders: new Set(),
    px: START_X, py: SURFACE - 1, facing: 1,
    swingMs: p.stats.swingMs, moveMs: p.stats.moveMs,
    nextSwing: 0, nextMove: 0, nextFall: 0,
    energy: maxEnergy, maxEnergy, lastT: now,
    carried: {}, carriedXp: 0, banked: {}, bankedXp: 0, carriedItems: {}, bankedItems: {}, snacksEaten: 0, deepest: 0,
    over: false, failed: false, lost: {},
    startedAt: now,
  };
}

export const depthOf = (r: MineRun) => Math.max(0, r.py - SURFACE + 1);
export const isSolid = (r: MineRun, x: number, y: number) => r.grid[y]?.[x] !== Tile.Air;
const spend = (r: MineRun, base: number) => { r.energy -= base * depthDrain(depthOf(r)); };

export type ActResult = null | { kind: 'move' } | { kind: 'swing'; broke?: { x: number; y: number; tile: Tile }; found?: string; bagFull?: boolean; gas?: boolean };

/** Step or swing toward (dx, dy) if that action's cooldown is ready. */
export function act(r: MineRun, dx: number, dy: number, now: number): ActResult {
  if (r.over) return null;
  const tx = r.px + dx, ty = r.py + dy;
  if (dx) r.facing = dx;
  const t = r.grid[ty]?.[tx];
  if (t === undefined || t === Tile.Wall) return null;
  if (ty < SURFACE - 1) return null; // can't climb into the sky
  if (t === Tile.Air) {
    if (now < r.nextMove) return null;
    r.nextMove = now + r.moveMs;
    spend(r, ENERGY_PER_STEP);
    if (dy === -1) r.ladders.add(`${r.px},${r.py}`); // climbing places ladders
    r.px = tx; r.py = ty;
    if (dy === -1) r.ladders.add(`${tx},${ty}`);
    return { kind: 'move' };
  }
  if (now < r.nextSwing) return null;
  r.nextSwing = now + r.swingMs;
  spend(r, ENERGY_PER_SWING);
  const key = `${tx},${ty}`;
  const d = (r.dmg.get(key) ?? 0) + r.p.stats.pickPower;
  if (d < HP[t]) { r.dmg.set(key, d); return { kind: 'swing' }; }
  r.grid[ty][tx] = Tile.Air;
  r.nextMove = Math.max(r.nextMove, now + r.moveMs); // stepping into the hole is a later tick
  r.dmg.delete(key);
  const loot = LOOT[t];
  if (loot) r.carried[loot] = (r.carried[loot] ?? 0) + 1;
  r.carriedXp += HP[t];
  const broke = { x: tx, y: ty, tile: t };
  if (t === Tile.Gas) { spend(r, GAS_ENERGY); return { kind: 'swing', broke, gas: true }; }
  const roll = rand(tx, ty, (r.p.seed ?? 0) + 99);
  const find = t === Tile.Chest ? pickLoot(CHEST_LOOT, roll) : deepFind(t, ty - SURFACE, roll);
  if (!find) return { kind: 'swing', broke };
  const n = Object.values(r.carriedItems).length + Object.values(r.bankedItems).length;
  if (n >= (r.p.bagFree ?? 0)) return { kind: 'swing', broke, bagFull: true };
  r.carriedItems[find] = (r.carriedItems[find] ?? 0) + 1;
  return { kind: 'swing', broke, found: find };
}

/** Advance time: energy drain, gravity, depositing at the cart, passing out. */
export function tick(r: MineRun, now: number): { deposited?: boolean; failed?: boolean } {
  if (r.over) return {};
  r.deepest = Math.max(r.deepest, depthOf(r));
  spend(r, (ENERGY_PER_SECOND * (now - r.lastT)) / 1000);
  r.lastT = now;
  if (now >= r.nextFall && now >= r.nextMove && !isSolid(r, r.px, r.py + 1) && !r.ladders.has(`${r.px},${r.py}`)) {
    r.py++;
    r.nextFall = now + FALL_MS;
  }
  let deposited = false;
  if (r.py === SURFACE - 1 && Math.abs(r.px - STATION_X) <= 1 && (Object.keys(r.carried).length || r.carriedXp || Object.keys(r.carriedItems).length)) {
    for (const [k, v] of Object.entries(r.carried)) r.banked[k] = (r.banked[k] ?? 0) + v;
    r.bankedXp += r.carriedXp;
    for (const [k, v] of Object.entries(r.carriedItems)) r.bankedItems[k] = (r.bankedItems[k] ?? 0) + v;
    r.carried = {}; r.carriedXp = 0; r.carriedItems = {};
    deposited = true;
  }
  if (r.energy <= 0) {
    r.energy = 0; r.over = true; r.failed = true;
    r.lost = r.carried; r.carried = {}; r.carriedXp = 0; r.carriedItems = {};
    return { deposited, failed: true };
  }
  return { deposited };
}

/** What leaving the mine pays out: only deposited loot, with tier and pickaxe bonuses. */
export function runValue(r: MineRun, raw: Record<string, number>): Delta {
  const mult = TIERS[r.p.tier].rewardMult * r.p.stats['yield.mining'];
  return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Math.floor(v * mult)]));
}
export function runResult(r: MineRun): RunResult {
  return {
    gain: runValue(r, r.banked), cost: {}, xp: Math.floor(r.bankedXp * TIERS[r.p.tier].xpMult),
    items: r.bankedItems, used: r.snacksEaten ? { snack: r.snacksEaten } : undefined, depth: r.deepest,
  };
}

/** Eat a snack you brought: restores energy. */
export function eatSnack(r: MineRun): boolean {
  if (r.over || r.snacksEaten >= (r.p.snacks ?? 0)) return false;
  r.snacksEaten++;
  r.energy = Math.min(r.maxEnergy, r.energy + (item('snack').use?.energy ?? 0));
  return true;
}
