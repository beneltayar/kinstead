// Farm actions: till, plant, water, sprinkler, fertilize, harvest.
import { addDelta } from '../../core/resources.ts';
import { levelFromXp, type RunResult } from '../../core/skills.ts';
import { stats } from '../../core/stats.ts';
import { clone, pay, type Player, type Town } from '../../core/town.ts';
import {
  FERTILIZER_COST, FERTILIZER_LEVEL, SEEDS, SOIL_NAMES, SPRINKLER_COST, SPRINKLER_LEVEL, TERRAIN,
  terrainAt, tillMs, workSlots, type SeedId, type TileState,
} from './defs.ts';
import { settle, soilGrade, tileView } from './weather.ts';

type Growing = Extract<TileState, { s: 'growing' }>;

export function harvestResult(seed: SeedId, grade: number, farmingLevel: number, yieldMult: number): RunResult {
  const def = SEEDS[seed];
  return {
    gain: { wheat: Math.floor(def.yield * (1 + 0.25 * grade) * (1 + 0.02 * (farmingLevel - 1)) * yieldMult) },
    cost: {},
    xp: Math.round(4 + 12 * Math.sqrt(def.growMs / 60_000)), // diminishing: long crops are mostly about yield
  };
}

export const farmActions = {
  till(town: Town, me: Player, idx: number, now: number) {
    const t = clone(town);
    const tile = t.farm[idx];
    if (tileView(tile.state, now, idx, t.code).s !== 'wild') throw new Error('Tile is not wild');
    const terrain = terrainAt(idx);
    if (me.tools.farming < TERRAIN[terrain].hoe) throw new Error(`${TERRAIN[terrain].name} needs a level ${TERRAIN[terrain].hoe} hoe`);
    const lvl = levelFromXp(me.xp.farming);
    const busy = t.farm.filter((f) => f.state.s === 'tilling' && f.state.by === me.id && now < f.state.until).length;
    if (busy >= workSlots(lvl)) throw new Error(`You can work ${workSlots(lvl)} tile(s) at once`);
    tile.state = { s: 'tilling', start: now, until: now + tillMs(terrain, lvl, me.tools.farming), by: me.id, spr: tile.state.spr, w: tile.state.w };
    tile.rev++;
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
    pay(t, def.cost);
    tile.state = { s: 'growing', seed, planted: now, need: def.growMs, grown: 0, since: now, g, w: v.w, spr: v.spr };
    tile.rev++;
    return { town: t, tile, cost: def.cost };
  },
  water(town: Town, me: Player, idx: number, now: number) {
    const t = clone(town);
    const tile = t.farm[idx];
    const v = tileView(tile.state, now, idx, t.code);
    if (v.s === 'wild' || v.s === 'tilling') throw new Error('Nothing to water here');
    if (v.spr || (v.w ?? 0) > now) throw new Error('Already watered');
    tile.state = { ...settle(tile.state, now, t.code), w: now + stats(t, me.id, now).wateringMs };
    tile.rev++;
    return { town: t, tile };
  },
  sprinkler(town: Town, me: Player, idx: number, now: number) {
    const t = clone(town);
    const tile = t.farm[idx];
    if (levelFromXp(me.xp.farming) < SPRINKLER_LEVEL) throw new Error(`Sprinklers need farming level ${SPRINKLER_LEVEL}`);
    if (tile.state.spr) throw new Error('Already has a sprinkler');
    pay(t, SPRINKLER_COST);
    tile.state = { ...settle(tile.state, now, t.code), spr: true };
    tile.rev++;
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
    tile.rev++;
    return { town: t, tile, cost: FERTILIZER_COST };
  },
  harvest(town: Town, me: Player, idx: number, now: number) {
    const t = clone(town);
    const tile = t.farm[idx];
    const v = tileView(tile.state, now, idx, t.code);
    if (v.s !== 'growing' || !v.ripe) throw new Error('Not ripe yet');
    const st = stats(t, me.id, now);
    const r = harvestResult(v.seed, soilGrade(v), levelFromXp(me.xp.farming), st['yield.farming']);
    addDelta(t.resources, r.gain);
    r.xp = Math.floor(r.xp * st['xp.farming']);
    t.players.find((p) => p.id === me.id)!.xp.farming += r.xp;
    tile.state = { s: 'tilled', g: soilGrade(v), w: tile.state.w, spr: tile.state.spr };
    tile.rev++;
    return { town: t, tile, result: r };
  },
};
