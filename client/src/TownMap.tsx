import { useState } from 'react';
// 2.5D isometric town map drawn in SVG. Click a building to enter it.
import {
  BUILDINGS, BUILDING_DEFS, effLevel, workersAt, isBuilding, isUnlocked, pendingProduction, fmtDelta,
  actions, bossOf, raidDamage, raidHp, raidOf, fieldCounts, forageLeft, goals, item, PROJECTS, PROJECT_IDS, isDone, type ProjectId,
  type Town, type Player,
  type BuildingId,
} from '../../shared/game.ts';
import type { Ctx } from './App.tsx';
import { BuildingArt, Scaffold } from './art/buildings.tsx';
import { Bush, ProjectArt, Tree, Worker } from './art/decor.tsx';

/** What the shared field needs right now, as icon+count chips for the map banner. */
function farmNeeds(town: Town, me: Player, now: number): string {
  const { ripe, dry, empty, wild } = fieldCounts(town, me.id, now);
  return [ripe && `🧺${ripe}`, dry && `💧${dry}`, empty && `🌱${empty}`, wild && `⛏️${wild}`].filter(Boolean).join(' ');
}

const TW = 96; // tile width
const TH = 48; // tile height
const N = 9; // grid size
/** Where each finished project stands (grid coords). */
const PROJECT_POS: Record<ProjectId, [number, number]> = {
  well: [2.9, 5.8], lanterns: [0.3, 3.0], exchange: [8.6, 3.2], statue: [1.6, 3.9], bridge: [8.7, 7.4],
  gardens: [2.3, 0.4], clock: [8.3, 1.2], fireworks: [0.5, 7.7], rail: [0.2, 6.8], observatory: [7.0, 0.1], academy: [8.9, 4.2],
};
const iso = (x: number, y: number) => ({ x: (x - y) * (TW / 2), y: (x + y) * (TH / 2) });

const PLOTS: Record<BuildingId, [number, number]> = {
  townhall: [4, 4], mine: [1, 2], farm: [6, 1], smelter: [1, 6], mill: [7, 4], market: [3.3, 1.3], forge: [4, 7.2], kitchen: [7, 7],
};
/** Forage spots (index = spot number in shared forage rules). */
const FORAGE_POS: [number, number][] = [[1.9, 4.4], [6, 5.7], [2.6, 5.6], [6.9, 9.4], [0.7, 5.2]];
const TREES: [number, number][] = [[0, 0], [0, 4], [3, 0], [8, 0], [8, 2], [0, 8], [2, 8.5], [8.5, 8.5], [5.5, 2.6], [2.6, 4.6]];

export function fmtDur(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

export function TownMap({ ctx, onOpen }: { ctx: Ctx; onOpen: (id: BuildingId) => void }) {
  const [allGoals, setAllGoals] = useState(false);
  const { town, now, me, act } = ctx;
  const order = [...BUILDINGS].sort((a, b) => PLOTS[a][0] + PLOTS[a][1] - (PLOTS[b][0] + PLOTS[b][1]));
  const minX = iso(0, N).x - TW / 2, maxX = iso(N, 0).x + TW / 2;

  const gs = goals(town, me, now);
  return (
    <div className="map-area">
      <div className="goals">
        {(allGoals ? gs : gs.slice(0, 1)).map((g, i) => (
          <button key={i} className={`goal ${g.kind}`} onClick={() => g.open && onOpen(g.open as BuildingId)} disabled={!g.open}>
            <span>{g.icon}</span>
            <span className="goal-text">{g.text}{g.pct !== undefined && <span className="goal-bar"><span style={{ width: `${Math.max(3, Math.min(100, g.pct * 100))}%` }} /></span>}</span>
          </button>
        ))}
        {gs.length > 1 && <button className="goal more" onClick={() => setAllGoals(!allGoals)}>{allGoals ? 'Fewer goals ▴' : `+${gs.length - 1} more goals ▾`}</button>}
      </div>
      <div className="map-wrap" ref={(el) => { if (el && !el.dataset.centered) { el.dataset.centered = "1"; el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2; } }}>
      <svg className="map" viewBox={`${minX} -120 ${maxX - minX} ${N * TH + 160}`}>
        {/* island edge, then ground */}
        <polygon points={`${iso(0, N).x},${iso(0, N).y} ${iso(N, N).x},${iso(N, N).y} ${iso(N, 0).x},${iso(N, 0).y} ${iso(N, 0).x},${iso(N, 0).y + 16} ${iso(N, N).x},${iso(N, N).y + 16} ${iso(0, N).x},${iso(0, N).y + 16}`} fill="#9a6e48" stroke="#3b2f24" strokeWidth="1.4" strokeLinejoin="round" />
        {[...Array(N * N).keys()].map((i) => {
          const x = i % N, y = Math.floor(i / N);
          const p = iso(x, y);
          const g = (x * 7 + y * 13) % 3;
          return <polygon key={i} points={`${p.x},${p.y} ${p.x + TW / 2},${p.y + TH / 2} ${p.x},${p.y + TH} ${p.x - TW / 2},${p.y + TH / 2}`}
            fill={['#9cc96c', '#93c264', '#a3cf74'][g]} stroke="#8bba5e" strokeWidth="0.6" />;
        })}
        {/* dirt paths from the town hall */}
        {BUILDINGS.filter((b) => b !== 'townhall').map((b) => {
          const a = iso(PLOTS.townhall[0] + 0.5, PLOTS.townhall[1] + 0.5), c = iso(PLOTS[b][0] + 0.5, PLOTS[b][1] + 0.5);
          return <line key={b} x1={a.x} y1={a.y} x2={c.x} y2={c.y} stroke="#dcc79c" strokeWidth="12" strokeLinecap="round" />;
        })}
        {TREES.map(([x, y], i) => {
          const p = iso(x + 0.5, y + 0.5);
          return <g key={i} transform={`translate(${p.x} ${p.y})`}><Tree variant={i} /></g>;
        })}

        {/* finished town projects stand around the square */}
        {PROJECT_IDS.filter((id) => isDone(town, id)).map((id) => {
          const [x, y] = PROJECT_POS[id];
          const p = iso(x, y);
          return <g key={id} transform={`translate(${p.x} ${p.y})`}><title>{PROJECTS[id].name}</title><ProjectArt id={id} /></g>;
        })}

        {order.map((id) => {
          const b = town.buildings[id];
          const [gx, gy] = PLOTS[id];
          const p = iso(gx + 0.5, gy + 0.5);
          const lvl = effLevel(b, now);
          const building = isBuilding(b, now);
          const unlocked = isUnlocked(town, id, now);
          const pending = id === 'farm' && lvl > 0 ? farmNeeds(town, me, now) : fmtDelta(pendingProduction(town, id, now), '+');
          const def = BUILDING_DEFS[id];
          return (
            <g key={id} transform={`translate(${p.x} ${p.y})`} className="plot" onClick={() => onOpen(id)}>
              <polygon points="-44,0 0,22 44,0 0,-22" fill="transparent" />
              {lvl > 0 && <BuildingArt id={id} level={lvl} />}
              {lvl === 0 && !building && (
                <g opacity={unlocked ? 1 : 0.55}>
                  <polygon points="-40,0 0,20 40,0 0,-20" fill="#00000014" stroke="#5a4330" strokeDasharray="5 4" strokeWidth="1.5" />
                  <text y="5" textAnchor="middle" fontSize="18">{unlocked ? '➕' : '🔒'}</text>
                </g>
              )}
              {building && <g transform={lvl > 0 ? 'translate(0 -6)' : ''}><Scaffold /></g>}
              {id === 'mine' && lvl > 0 && !raidOf(town, now).doneAt && (
                <g transform="translate(40 -18)"><title>{`${bossOf(now).name}: ${raidHp(town) - raidDamage(raidOf(town, now))} hp left`}</title><circle cy="-6" r="13" fill="#fffaf2" stroke="#a3402c" strokeWidth="2" /><text fontSize="16" textAnchor="middle">{bossOf(now).icon}</text></g>
              )}
              <g transform="translate(0 34)">
                <rect x="-46" y="-11" width="92" height="18" rx="9" fill="#fffaf2e6" />
                {workersAt(town, id).map((w, i) => (
                  <g key={w.id} transform={`translate(${i * 14 - (workersAt(town, id).length - 1) * 7} 26)`}><Worker /></g>
                ))}
                <text textAnchor="middle" fontSize="11" fontWeight="600" fill="#3b2f24">
                  {lvl === 0 && !building ? (unlocked ? `Build ${def.name}` : `${def.name} · TH ${def.requires}`) : `${def.name} ${lvl > 0 ? lvl : ''}`}
                </text>
                {workersAt(town, id).length > 0 && <title>{`Working here: ${workersAt(town, id).map((w) => w.name).join(', ')}`}</title>}
              </g>
              {building && (
                <g transform="translate(0 -70)">
                  <rect x="-36" y="-11" width="72" height="18" rx="9" fill="#3b2f24" />
                  <text textAnchor="middle" fontSize="11" fill="white">🏗️ {fmtDur(b.readyAt - now)}</text>
                </g>
              )}
              {!building && pending && (
                <g transform="translate(0 -62)"><g className="bubble">
                  <rect x={-Math.max(34, pending.length * 4)} y="-12" width={Math.max(68, pending.length * 8)} height="20" rx="10" fill={id === 'farm' ? '#3d6e9e' : '#4f8a3c'} />
                  <text textAnchor="middle" fontSize="11" fill="white">{pending}</text>
                </g></g>
              )}
            </g>
          );
        })}

        {/* forage spots: first to tap takes the item */}
        {forageLeft(town, now).map((id, spot) => {
          if (!id) return null;
          const p = iso(FORAGE_POS[spot][0], FORAGE_POS[spot][1]);
          return (
            <g key={`f${spot}`} transform={`translate(${p.x} ${p.y})`} className="plot forage" onClick={() => act((t) => actions.forage(t, me.id, spot, Date.now()), `Found ${item(id).icon} ${item(id).name}`)}>
              <Bush />
              <g className="bubble"><text y="-28" textAnchor="middle" fontSize="16">{item(id).icon}</text></g>
            </g>
          );
        })}
      </svg>
      </div>
    </div>
  );
}
