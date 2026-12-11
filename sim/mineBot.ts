// Headless mining bot: plays real dives with the shared mine engine on a virtual clock.
import { ENERGY_PER_SECOND, ENERGY_PER_STEP, depthDrain, type RunResult } from '../shared/game.ts';
import { START_X, STATION_X, SURFACE, Tile, act, createRun, depthOf, runResult, tick, type MineParams } from '../shared/features/mine/engine.ts';

export interface DiveSample { result: RunResult; ms: number; failed: boolean }

const STEP = 16; // ms per bot tick

/**
 * Strategy: dig straight down the start column, chipping out ore/gems beside it, and head back
 * up when remaining energy is close to what the climb costs (with a safety margin). Deposit,
 * then go again while energy lasts.
 */
export function playDive(p: MineParams): DiveSample {
  const r = createRun(p, 0);
  let now = 0;
  let mode: 'down' | 'up' | 'home' = 'down';
  let lastProgress = 0, lastKey = '';
  while (!r.over && now < 15 * 60_000) {
    now += STEP;
    tick(r, now);
    if (r.over) break;
    const d = depthOf(r);
    const climbCost = (d + 4) * (ENERGY_PER_STEP + (ENERGY_PER_SECOND * r.moveMs) / 1000) * depthDrain(d);
    const atTop = r.py === SURFACE - 1;

    if (mode === 'down') {
      if (r.energy <= climbCost * 1.5 + 6) { mode = 'up'; continue; }
      const below = r.grid[r.py + 1]?.[r.px];
      const side = [-1, 1].find((dx) => [Tile.Ore, Tile.Gem].includes(r.grid[r.py]?.[r.px + dx]));
      if (side !== undefined && r.py >= SURFACE) act(r, side, 0, now);
      else if (below === Tile.Wall) mode = 'up'; // hit bedrock
      else if (r.px !== START_X) act(r, Math.sign(START_X - r.px), 0, now);
      else act(r, 0, 1, now);
    } else if (mode === 'up') {
      if (!atTop) act(r, 0, -1, now);
      else if (Math.abs(r.px - STATION_X) > 1) act(r, -1, 0, now);
      else {
        // deposited (tick does it); go again if there's enough energy for a worthwhile dive
        mode = r.energy > r.maxEnergy * 0.35 ? 'down' : 'home';
      }
    } else break;

    // stuck guard (e.g. a ledge the bot can't handle)
    const key = `${r.px},${r.py},${Math.round(r.energy)}`;
    if (key !== lastKey) { lastKey = key; lastProgress = now; }
    else if (now - lastProgress > 20_000) break;
  }
  return { result: runResult(r), ms: now, failed: r.failed };
}

/** Cached dive samples per parameter set, so each upgrade combination is only played once. */
const cache = new Map<string, DiveSample[]>();
export function diveSamples(p: Omit<MineParams, 'seed'>, n = 40): DiveSample[] {
  const key = JSON.stringify(p);
  let s = cache.get(key);
  if (!s) {
    s = Array.from({ length: n }, (_, i) => playDive({ ...p, seed: 1000 + i * 37 }));
    cache.set(key, s);
  }
  return s;
}
export const cacheSize = () => cache.size;
