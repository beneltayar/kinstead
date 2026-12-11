// Farm actions: till, plant, water, sprinkler, fertilize, harvest.
import { addDelta } from '../../core/resources.ts';
import { levelFromXp, type RunResult } from '../../core/skills.ts';
import { stats } from '../../core/stats.ts';
import { clone, pay, type Player, type Town } from '../../core/town.ts';
import { hash01 } from '../../core/rng.ts';
import { isDone } from '../projects/projects.ts';
import { seedItem } from '../items/defs.ts';
import { STORAGE_SLOTS, fits, invMut, removeItems } from '../items/inventory.ts';
import { earnWages, storageOf } from '../items/actions.ts';
import {
  FERTILIZER_COST, FERTILIZER_LEVEL, SEED_RETURN, SEEDS, SOIL_NAMES, SPRINKLER_COST, SPRINKLER_LEVEL, TERRAIN,
  farmSize, terrainAt, tillMs, workSlots, type SeedId, type TileState,
} from './defs.ts';
import { effLevel } from '../town/buildings.ts';
import { settle, soilGrade, tileView } from './weather.ts';

type Growing = Extract<TileState, { s: 'growing' }>;
/** Yield bonus for a crop that never went dry and was harvested on time. */
export const PERFECT_BONUS = 1.25;
/** One crop is in season each week (same for every town): it yields more. */
export const SEASON_BONUS = 1.5;
const WEEK_MS = 7 * 86_400_000;
export const inSeason = (now: number): SeedId => {
  const crops = (Object.keys(SEEDS) as SeedId[]).filter((k) => !SEEDS[k].free);
  return crops[Math.floor(now / WEEK_MS) % crops.length];
};
/** A crop is perfect if it never went dry and is picked promptly (within 15% of its grow time). */
export const stillPerfect = (v: { fert?: boolean; planted: number; need: number }, now: number) => !v.fert && now - v.planted <= v.need * 1.15;

export function harvestResult(seed: SeedId, grade: number, farmingLevel: number, yieldMult: number): RunResult {
  const def = SEEDS[seed];
  return {
    gain: { wheat: Math.floor(def.yield * (1 + 0.25 * grade) * (1 + 0.02 * (farmingLevel - 1)) * yieldMult) },
    cost: {},
    xp: Math.round(4 + 12 * Math.sqrt(def.growMs / 60_000)), // diminishing: long crops are mostly about yield
  };
}

/** What the field needs right now (map banner, app badge). `wild` = land your hoe can clear. */
export function fieldCounts(t: Town, meId: string, now: number) {
  const size = farmSize(effLevel(t.buildings.farm, now)), hoe = stats(t, meId, now).hoe;
  const c = { ripe: 0, dry: 0, empty: 0, wild: 0 };
  for (const f of t.farm) {
    if (f.idx >= size) continue;
    const v = tileView(f.state, now, f.idx, t.code);
    if (v.s === 'growing' && v.ripe) c.ripe++;
    else if ((v.s === 'growing' || v.s === 'tilled') && !v.wet) c.dry++;
    if (v.s === 'tilled') c.empty++;
    if (v.s === 'wild' && hoe >= TERRAIN[terrainAt(f.idx)].hoe) c.wild++;
  }
  return c;
}

export const farmActions = {
  till(town: Town, me: Player, idx: number, now: number) {
    const t = clone(town);
    const tile = t.farm[idx];
    if (tileView(tile.state, now, idx, t.code).s !== 'wild') throw new Error('Tile is not wild');
    const terrain = terrainAt(idx);
    const hoe = stats(t, me.id, now).hoe;
    if (hoe < TERRAIN[terrain].hoe) throw new Error(`${TERRAIN[terrain].name} needs a level ${TERRAIN[terrain].hoe} hoe`);
    const lvl = levelFromXp(me.xp.farming);
    const busy = t.farm.filter((f) => f.state.s === 'tilling' && f.state.by === me.id && now < f.state.until).length;
    if (busy >= workSlots(lvl)) throw new Error(`You can work ${workSlots(lvl)} tile(s) at once`);
    tile.state = { s: 'tilling', start: now, until: now + tillMs(terrain, lvl, hoe), by: me.id, spr: tile.state.spr, w: tile.state.w };
    return { town: t, tile };
  },
  plant(town: Town, me: Player, idx: number, seed: SeedId, now: number) {
    const t = clone(town);
    const tile = t.farm[idx];
    const def = SEEDS[seed];
    const v = tileView(tile.state, now, idx, t.code);
    if (v.s !== 'tilled') throw new Error('Till the tile first');
    if (levelFromXp(me.xp.farming) < def.minLevel) throw new Error(`Needs farming level ${def.minLevel}`);
    const g = soilGrade(v);
    if (g < def.minSoil) throw new Error(`${def.name} needs ${SOIL_NAMES[def.minSoil].toLowerCase()} or better`);
    if (!def.free) {
      // use your own seeds first, then the town's
      const id = seedItem(seed);
      const mine = invMut(t.players.find((p) => p.id === me.id)!);
      if ((mine.bag[id] ?? 0) > 0) removeItems(mine.bag, { [id]: 1 });
      else if ((storageOf(t)[id] ?? 0) > 0) removeItems(storageOf(t), { [id]: 1 });
      else throw new Error(`No ${def.name.toLowerCase()} seeds — forage, harvest or buy some`);
    }
    tile.state = { s: 'growing', seed, planted: now, need: def.growMs, grown: 0, since: now, g, w: v.w, spr: v.spr };
    return { town: t, tile };
  },
  water(town: Town, me: Player, idx: number, now: number) {
    const t = clone(town);
    const tile = t.farm[idx];
    const v = tileView(tile.state, now, idx, t.code);
    if (v.s === 'wild' || v.s === 'tilling') throw new Error('Nothing to water here');
    if (v.spr || (v.w ?? 0) > now) throw new Error('Already watered');
    tile.state = { ...settle(tile.state, now, t.code), w: now + stats(t, me.id, now).wateringMs };
    return { town: t, tile };
  },
  sprinkler(town: Town, me: Player, idx: number, now: number) {
    const t = clone(town);
    const tile = t.farm[idx];
    if (levelFromXp(me.xp.farming) < SPRINKLER_LEVEL) throw new Error(`Sprinklers need farming level ${SPRINKLER_LEVEL}`);
    if (tile.state.spr) throw new Error('Already has a sprinkler');
    pay(t, SPRINKLER_COST);
    tile.state = { ...settle(tile.state, now, t.code), spr: true };
    return { town: t, tile, cost: SPRINKLER_COST };
  },
  fertilize(town: Town, me: Player, idx: number, now: number) {
    const t = clone(town);
    const tile = t.farm[idx];
    const v = tileView(tile.state, now, idx, t.code);
    if (v.s !== 'growing' || v.fert || v.ripe) throw new Error('Nothing to fertilize');
    if (levelFromXp(me.xp.farming) < FERTILIZER_LEVEL) throw new Error(`Needs farming level ${FERTILIZER_LEVEL}`);
    pay(t, FERTILIZER_COST);
    const st = settle(tile.state, now, t.code) as Growing;
    tile.state = { ...st, fert: true, need: st.grown + Math.round((st.need - st.grown) / 2) };
    return { town: t, tile, cost: FERTILIZER_COST };
  },
  harvest(town: Town, me: Player, idx: number, now: number) {
    const t = clone(town);
    const tile = t.farm[idx];
    const v = tileView(tile.state, now, idx, t.code);
    if (v.s !== 'growing' || !v.ripe) throw new Error('Not ripe yet');
    const st = stats(t, me.id, now);
    const perfect = stillPerfect(v, now);
    const r = harvestResult(v.seed, soilGrade(v), levelFromXp(me.xp.farming), st['yield.farming'] * (perfect ? PERFECT_BONUS : 1) * (v.seed === inSeason(now) ? SEASON_BONUS : 1));
    addDelta(t.resources, r.gain);
    r.xp = Math.floor(r.xp * st['xp.farming']);
    const p = t.players.find((x) => x.id === me.id)!;
    p.xp.farming += r.xp;
    earnWages(p, r.xp);
    const back = seedItem(v.seed);
    if (!SEEDS[v.seed].free && hash01(`${t.code}:seed:${idx}:${v.planted}`) < (isDone(t, 'exchange') ? 0.9 : SEED_RETURN) && fits(storageOf(t), { [back]: 1 }, STORAGE_SLOTS)) {
      storageOf(t)[back] = (storageOf(t)[back] ?? 0) + 1;
      r.items = { [back]: 1 };
    }
    tile.state = { s: 'tilled', g: soilGrade(v), w: tile.state.w, spr: tile.state.spr };
    return { town: t, tile, result: r, perfect };
  },
};
