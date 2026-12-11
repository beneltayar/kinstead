// The town's single shared field. Starter plots are ready to plant right away; meadow, rocky
// ground and forest take real working time (and better hoes) to clear, but give richer soil
// for slower, bigger crops. Tap a tile to do the next thing it needs.
import { useState } from 'react';
import {
  FARM_COLS, canAfford, harvestResult, FERTILIZER_COST, FERTILIZER_LEVEL, SEEDS, SOIL_NAMES, SPRINKLER_COST, SPRINKLER_LEVEL, TERRAIN, actions,
  effLevel, farmSize, fmtDelta, isRaining, levelFromXp, nextWeatherChange, soilGrade, terrainAt, tileView, tillMs,
  workSlots, perkLevel, stats, type SeedId, type Town,
} from '../../../shared/game.ts';
import * as api from '../api.ts';
import type { Ctx } from '../App.tsx';
import { fmtDur } from '../TownMap.tsx';

const SOIL_CLASS = ['poor', 'good', 'rich', 'loamy'];

export function FarmView({ ctx }: { ctx: Ctx }) {
  const { town, me, now, act } = ctx;
  const [seed, setSeed] = useState<SeedId>('sprouts');
  const [mode, setMode] = useState<'plant' | 'fert' | 'sprinkler'>('plant');
  const fert = mode === 'fert';
  const setFert = (f: boolean | ((x: boolean) => boolean)) => {
    const v = typeof f === 'function' ? f(fert) : f;
    setMode(v ? 'fert' : 'plant');
  };
  const lvl = levelFromXp(me.xp.farming);
  const hoe = me.tools.farming;
  const size = farmSize(effLevel(town.buildings.farm, now));
  const meIn = (t: Town) => t.players.find((p) => p.id === me.id)!;

  const tap = (idx: number) => {
    const at = Date.now();
    const v = tileView(town.farm[idx].state, at, idx, town.code);
    const oldRev = town.farm[idx].rev;
    if (mode === 'sprinkler') {
      act((t) => actions.sprinkler(t, meIn(t), idx, at).town,
        (b) => { const r = actions.sprinkler(b, meIn(b), idx, at); return api.writeTile(b.code, r.tile, oldRev, r.cost); },
        '🚿 Sprinkler installed — this tile stays wet');
    } else if (v.s === 'wild') {
      act((t) => actions.till(t, meIn(t), idx, at).town,
        (b) => api.writeTile(b.code, actions.till(b, meIn(b), idx, at).tile, oldRev));
    } else if (v.s === 'tilled') {
      act((t) => actions.plant(t, meIn(t), idx, seed, at).town,
        (b) => { const r = actions.plant(b, meIn(b), idx, seed, at); return api.writeTile(b.code, r.tile, oldRev, r.cost); });
    } else if (v.s === 'growing' && v.ripe) {
      const r = actions.harvest(town, me, idx, at).result;
      act((t) => actions.harvest(t, meIn(t), idx, at).town,
        (b) => { const h = actions.harvest(b, meIn(b), idx, at); return api.harvestTile(b, meIn(b), h.tile, oldRev, h.result); },
        `${fmtDelta(r.gain, '+')} · +${r.xp} xp`);
    } else if (v.s === 'growing' && !fert && !v.wet) {
      water(idx);
    } else if (v.s === 'growing' && fert) {
      act((t) => actions.fertilize(t, meIn(t), idx, at).town,
        (b) => { const r = actions.fertilize(b, meIn(b), idx, at); return api.writeTile(b.code, r.tile, oldRev, r.cost); },
        '🧪 Fertilized — growing twice as fast');
    }
  };

  const water = (idx: number) => {
    const at = Date.now();
    const oldRev = town.farm[idx].rev;
    act((t) => actions.water(t, meIn(t), idx, at).town,
      (b) => api.writeTile(b.code, actions.water(b, meIn(b), idx, at).tile, oldRev), '💧 Watered');
  };
  const dry = town.farm.filter((f) => {
    if (f.idx >= size) return false;
    const v = tileView(f.state, now, f.idx, town.code);
    return (v.s === 'growing' && !v.ripe || v.s === 'tilled') && !v.wet;
  }).map((f) => f.idx);
  const waterAll = () => {
    const at = Date.now();
    const revs = new Map(dry.map((i) => [i, town.farm[i].rev]));
    act((t) => dry.reduce((acc, i) => actions.water(acc, meIn(acc), i, at).town, t),
      async (b) => {
        let cur = b;
        for (const i of dry) {
          const r = actions.water(cur, meIn(cur), i, at);
          cur = r.town;
          await api.writeTile(b.code, r.tile, revs.get(i)!).catch(() => {}); // someone else got it
        }
      }, `💧 Watered ${dry.length} tiles`);
  };
  const raining = isRaining(town.code, now);
  const weatherIn = nextWeatherChange(town.code, now) - now;
  const name = (id: string) => town.players.find((p) => p.id === id)?.name ?? '?';
  const working = town.farm.filter((f) => f.state.s === 'tilling' && f.state.by === me.id && now < f.state.until).length;

  return (
    <div className={`card field-card ${raining ? 'raining' : ''}`}>
      {raining && <div className="rainfx" aria-hidden>{Array.from({ length: 40 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i * 0.137) % 1}s`, animationDuration: `${0.6 + ((i * 7) % 5) / 10}s` }} />)}</div>}
      <div className="row">
        <h3>🌾 The field</h3>
        <span className={`weather ${raining ? 'rain' : ''}`}>
          {raining ? `🌧️ Raining${perkLevel('clouds', me) ? ` · stops in ${fmtDur(weatherIn)}` : ''}` : `☀️ Dry${perkLevel('forecast', me) ? ` · rain in ${fmtDur(weatherIn)}` : ''}`}
        </span>
        <small>working {working}/{workSlots(lvl)} tiles · watering lasts {fmtDur(stats(town, me.id, now).wateringMs)}</small>
        <button disabled={!dry.length} onClick={waterAll}>💧 Water all ({dry.length})</button>
      </div>
      <div className="seed-bar">
        {(Object.keys(SEEDS) as SeedId[]).map((id) => {
          const s = SEEDS[id];
          const locked = lvl < s.minLevel;
          const broke = !canAfford(town.resources, s.cost);
          return (
            <button key={id} className={`seed ${seed === id && !fert ? 'on' : ''}`} disabled={locked || broke}
              onClick={() => { setSeed(id); setFert(false); }}
              title={`Grows in ${fmtDur(s.growMs)} · base yield ${s.yield}🌾 · needs ${SOIL_NAMES[s.minSoil].toLowerCase()}+ ${fmtDelta(s.cost) && '· costs ' + fmtDelta(s.cost)}`}>
              {locked ? '🔒' : s.icon} {s.name}
              <small>{locked ? `lv ${s.minLevel}` : `${fmtDur(s.growMs)} · ${SOIL_NAMES[s.minSoil].split(' ')[0]}+ soil`}</small>
              <small className="yield">→ {fmtDelta(harvestResult(id, s.minSoil, lvl, stats(town, me.id, now)['yield.farming']).gain)}{fmtDelta(s.cost) && ` · costs ${fmtDelta(s.cost)}`}</small>
            </button>
          );
        })}
        <button className={`seed ${fert ? 'on' : ''}`} disabled={lvl < FERTILIZER_LEVEL || !canAfford(town.resources, FERTILIZER_COST)} onClick={() => setFert((f) => !f)}
          title={`Halves remaining grow time · costs ${fmtDelta(FERTILIZER_COST)}`}>
          {lvl < FERTILIZER_LEVEL ? '🔒' : '🧪'} Fertilizer <small>{lvl < FERTILIZER_LEVEL ? `lv ${FERTILIZER_LEVEL}` : fmtDelta(FERTILIZER_COST)}</small>
          <small className="yield">→ grows 2× faster</small>
        </button>
        <button className={`seed ${mode === 'sprinkler' ? 'on' : ''}`} disabled={lvl < SPRINKLER_LEVEL || !canAfford(town.resources, SPRINKLER_COST)}
          onClick={() => setMode((m) => (m === 'sprinkler' ? 'plant' : 'sprinkler'))} title="Keeps a tile wet forever">
          {lvl < SPRINKLER_LEVEL ? '🔒' : '🚿'} Sprinkler <small>{lvl < SPRINKLER_LEVEL ? `lv ${SPRINKLER_LEVEL}` : fmtDelta(SPRINKLER_COST)}</small>
          <small className="yield">→ tile always wet</small>
        </button>
      </div>

      <div className="field" style={{ gridTemplateColumns: `repeat(${FARM_COLS}, 1fr)` }}>
        {town.farm.map((tile) => {
          const terrain = terrainAt(tile.idx);
          const td = TERRAIN[terrain];
          if (tile.idx >= size)
            return <div key={tile.idx} className={`ftile locked ${terrain}`} title={`${td.name} — upgrade the farm to claim it`}><span className="ficon">{td.icon}</span><span className="flabel">🔒 Farm upgrade</span></div>;
          const v = tileView(tile.state, now, tile.idx, town.code);
          let icon = '', label = '', pct = 0, cls: string = v.s;
          if (v.s === 'wild') {
            cls = `wild ${terrain}`;
            icon = td.icon;
            label = hoe < td.hoe ? `🔒 Hoe ${td.hoe}` : `Clear · ${fmtDur(tillMs(terrain, lvl, hoe))}`;
          }
          if (v.s === 'tilling') {
            cls = `tilling ${terrain}`;
            icon = '⛏️';
            label = `${name(v.by)} · ${fmtDur(v.until - now)}`;
            pct = (now - v.start) / (v.until - v.start);
          }
          const wetCls = v.wet ? ' wet' : ' dry';
          if (v.s === 'tilled') { cls = `soil ${SOIL_CLASS[soilGrade(v)]}${wetCls}`; label = `Plant · ${SOIL_NAMES[soilGrade(v)].split(' ')[0]}`; }
          if (v.s === 'growing') {
            cls = `soil ${SOIL_CLASS[soilGrade(v)]}${v.ripe ? ' ripe' : wetCls}`;
            pct = Math.min(1, (v.grownNow ?? 0) / v.need);
            icon = v.ripe ? SEEDS[v.seed].icon : pct < 0.33 ? '🌱' : pct < 0.66 ? '☘️' : '🌿';
            label = v.ripe ? 'Harvest!' : v.wet ? `${fmtDur(v.need - (v.grownNow ?? 0))}${v.fert ? ' 🧪' : ''}` : '💧 Water me';
          }
          return (
            <button key={tile.idx} className={`ftile ${cls}`} onClick={() => tap(tile.idx)}
              title={v.s === 'growing' ? `${SEEDS[v.seed].name} → ${fmtDelta(harvestResult(v.seed, soilGrade(v), lvl, stats(town, me.id, now)['yield.farming']).gain)}` : td.name}>
              {v.spr && <span className="fspr">🚿</span>}
              <span className="ficon">{icon}</span>
              <span className="flabel">{label}</span>
              {pct > 0 && pct < 1 && <span className="fbar"><span style={{ width: `${pct * 100}%` }} /></span>}
            </button>
          );
        })}
      </div>
      <p className="hint">
        Crops only grow while the soil is wet: water them, wait for rain, or install sprinklers.
        Start on the starter plots with quick Sprouts. Clear meadow, rocky ground and forest for richer soil:
        slower crops, much bigger harvests. Tougher land needs a better hoe.
      </p>
    </div>
  );
}
