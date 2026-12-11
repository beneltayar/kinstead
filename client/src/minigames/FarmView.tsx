// The town's single shared field. Tiles change in real time: tilling takes work time,
// crops grow over minutes/hours. Tap a tile to do the next thing it needs.
import { useState } from 'react';
import {
  FARM_COLS, FERTILIZER_COST, FERTILIZER_LEVEL, SEEDS, actions, effLevel, farmSize, fmtDelta, levelFromXp,
  tileView, tillMs, workSlots, type SeedId, type Town,
} from '../../../shared/game.ts';
import * as api from '../api.ts';
import type { Ctx } from '../App.tsx';
import { fmtDur } from '../TownMap.tsx';

export function FarmView({ ctx }: { ctx: Ctx }) {
  const { town, me, now, act } = ctx;
  const [seed, setSeed] = useState<SeedId>('wheat');
  const [fert, setFert] = useState(false);
  const lvl = levelFromXp(me.xp.farming);
  const size = farmSize(effLevel(town.buildings.farm, now));
  const meIn = (t: Town) => t.players.find((p) => p.id === me.id)!;

  const tap = (idx: number) => {
    const at = Date.now();
    const v = tileView(town.farm[idx].state, at);
    const oldRev = town.farm[idx].rev;
    if (v.s === 'wild') {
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
    } else if (v.s === 'growing' && fert) {
      act((t) => actions.fertilize(t, meIn(t), idx, at).town,
        (b) => { const r = actions.fertilize(b, meIn(b), idx, at); return api.writeTile(b.code, r.tile, oldRev, r.cost); },
        '🧪 Fertilized — growing twice as fast');
    }
  };

  const name = (id: string) => town.players.find((p) => p.id === id)?.name ?? '?';
  const working = town.farm.filter((f) => f.state.s === 'tilling' && f.state.by === me.id && now < f.state.until).length;

  return (
    <div className="card">
      <div className="row">
        <h3>🌾 The field</h3>
        <small>Tilling: {fmtDur(tillMs(lvl, me.tools.farming))}/tile · working {working}/{workSlots(lvl)}</small>
      </div>
      <div className="seed-bar">
        {(Object.keys(SEEDS) as SeedId[]).map((id) => {
          const s = SEEDS[id];
          const locked = lvl < s.minLevel;
          return (
            <button key={id} className={`seed ${seed === id && !fert ? 'on' : ''}`} disabled={locked}
              onClick={() => { setSeed(id); setFert(false); }}
              title={`${fmtDur(s.growMs)} · yields ~${s.yield}🌾 ${fmtDelta(s.cost) && '· costs ' + fmtDelta(s.cost)}`}>
              {locked ? '🔒' : s.icon} {s.name} <small>{locked ? `lv ${s.minLevel}` : fmtDur(s.growMs)}</small>
            </button>
          );
        })}
        <button className={`seed ${fert ? 'on' : ''}`} disabled={lvl < FERTILIZER_LEVEL} onClick={() => setFert((f) => !f)}
          title={`Halves remaining grow time · costs ${fmtDelta(FERTILIZER_COST)}`}>
          {lvl < FERTILIZER_LEVEL ? '🔒' : '🧪'} Fertilizer <small>{lvl < FERTILIZER_LEVEL ? `lv ${FERTILIZER_LEVEL}` : fmtDelta(FERTILIZER_COST)}</small>
        </button>
      </div>

      <div className="field" style={{ gridTemplateColumns: `repeat(${FARM_COLS}, 1fr)` }}>
        {town.farm.map((tile) => {
          if (tile.idx >= size) return <div key={tile.idx} className="ftile locked" title="Upgrade the farm for more land">🌲</div>;
          const v = tileView(tile.state, now);
          let icon = '', label = '', pct = 0, cls = v.s;
          if (v.s === 'wild') { icon = '🌿'; label = 'Till'; }
          if (v.s === 'tilling') { icon = '⛏️'; label = `${name(v.by)} · ${fmtDur(v.until - now)}`; pct = 1 - (v.until - now) / tillMs(lvl, me.tools.farming); }
          if (v.s === 'tilled') { icon = ''; label = 'Plant'; }
          if (v.s === 'growing') {
            const total = v.until - v.planted;
            pct = Math.min(1, (now - v.planted) / total);
            icon = v.ripe ? SEEDS[v.seed].icon : pct < 0.33 ? '🌱' : pct < 0.66 ? '☘️' : '🌿';
            label = v.ripe ? 'Harvest!' : `${fmtDur(v.until - now)}${v.fert ? ' 🧪' : ''}`;
            if (v.ripe) cls = 'ripe' as typeof cls;
          }
          return (
            <button key={tile.idx} className={`ftile ${cls}`} onClick={() => tap(tile.idx)}>
              <span className="ficon">{icon}</span>
              <span className="flabel">{label}</span>
              {pct > 0 && pct < 1 && <span className="fbar"><span style={{ width: `${pct * 100}%` }} /></span>}
            </button>
          );
        })}
      </div>
      <p className="hint">Tap wild land to till it, tilled soil to plant, ripe crops to harvest. Upgrade the farm for more land.</p>
    </div>
  );
}
