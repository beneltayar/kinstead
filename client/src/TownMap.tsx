// 2.5D isometric town map drawn in SVG. Click a building to enter it.
import {
  BUILDINGS, BUILDING_DEFS, effLevel, isBuilding, isUnlocked, pendingProduction, fmtDelta, farmSize, tileView, terrainAt, TERRAIN,
  actions, forageLeft, goals, item, PROJECTS, PROJECT_IDS, isDone, type ProjectId,
  type Town, type Player,
  type BuildingId,
} from '../../shared/game.ts';
import type { Ctx } from './App.tsx';

/** What the shared field needs right now, as icon+count chips for the map banner. */
function farmNeeds(town: Town, me: Player, now: number): string {
  const size = farmSize(effLevel(town.buildings.farm, now));
  let ripe = 0, dry = 0, empty = 0, wild = 0;
  for (const f of town.farm) {
    if (f.idx >= size) continue;
    const v = tileView(f.state, now, f.idx, town.code);
    if (v.s === 'growing' && v.ripe) ripe++;
    else if ((v.s === 'growing' || v.s === 'tilled') && !v.wet) dry++;
    if (v.s === 'tilled') empty++;
    if (v.s === 'wild' && me.tools.farming >= TERRAIN[terrainAt(f.idx)].hoe) wild++;
  }
  return [ripe && `🧺${ripe}`, dry && `💧${dry}`, empty && `🌱${empty}`, wild && `⛏️${wild}`].filter(Boolean).join(' ');
}

const TW = 96; // tile width
const TH = 48; // tile height
const N = 9; // grid size
/** Where each finished project stands (grid coords). */
const PROJECT_POS: Record<ProjectId, [number, number]> = {
  well: [2.9, 5.8], lanterns: [0.3, 3.0], exchange: [8.6, 3.2], statue: [1.6, 3.9], bridge: [8.7, 7.4],
  gardens: [2.3, 0.4], clock: [8.3, 1.2], fireworks: [0.5, 7.7],
};
const iso = (x: number, y: number) => ({ x: (x - y) * (TW / 2), y: (x + y) * (TH / 2) });

const PLOTS: Record<BuildingId, [number, number]> = {
  townhall: [4, 4], mine: [1, 2], farm: [6, 1], smelter: [1, 6], mill: [7, 4], market: [3.3, 1.3], forge: [4, 7.2], kitchen: [7, 7],
};
/** Forage spots (index = spot number in shared forage rules). */
const FORAGE_POS: [number, number][] = [[2.4, 3.3], [6, 5.7], [2.7, 6.9], [5.7, 8.2], [0.7, 5.2]];
const TREES: [number, number][] = [[0, 0], [0, 4], [3, 0], [8, 0], [8, 2], [0, 8], [2, 8.5], [8.5, 8.5], [5.5, 2.6], [2.6, 4.6]];

export function fmtDur(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

function shade(hex: string, f: number) {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * f)));
  return `rgb(${c(n >> 16)}, ${c((n >> 8) & 255)}, ${c(n & 255)})`;
}

/** Isometric box with a pyramid roof, centred on (0,0) at its base. */
function IsoHouse({ color, roof, w, h, roofH = 22 }: { color: string; roof: string; w: number; h: number; roofH?: number }) {
  const hw = w / 2, hh = w / 4;
  const top = `0,${-hh - h} ${hw},${-h} 0,${hh - h} ${-hw},${-h}`;
  return (
    <g>
      <polygon points={`${-hw},0 0,${hh} 0,${hh - h} ${-hw},${-h}`} fill={color} />
      <polygon points={`${hw},0 0,${hh} 0,${hh - h} ${hw},${-h}`} fill={shade(color, 0.75)} />
      <polygon points={top} fill={shade(color, 1.15)} />
      {/* roof */}
      <polygon points={`${-hw - 4},${-h} 0,${hh - h + 2} 0,${-h - roofH}`} fill={roof} />
      <polygon points={`${hw + 4},${-h} 0,${hh - h + 2} 0,${-h - roofH}`} fill={shade(roof, 0.75)} />
      {/* door */}
      <polygon points={`${-hw * 0.35},${hh * 0.65} ${-hw * 0.12},${hh * 0.88} ${-hw * 0.12},${hh * 0.88 - 16} ${-hw * 0.35},${hh * 0.65 - 16}`} fill="#4a3424" />
    </g>
  );
}

function BuildingArt({ id, level }: { id: BuildingId; level: number }) {
  const def = BUILDING_DEFS[id];
  const h = 22 + level * 8;
  switch (id) {
    case 'mine':
      return (
        <g>
          <path d={`M -48 8 Q -30 ${-40 - level * 6} 0 ${-46 - level * 6} Q 32 ${-40 - level * 6} 48 8 Q 0 30 -48 8`} fill="#8d8a87" />
          <path d={`M -40 6 Q -20 ${-30 - level * 4} 10 ${-30 - level * 4}`} stroke="#a7a39f" strokeWidth="6" fill="none" />
          <path d="M -14 16 L -14 -6 Q -2 -20 10 -6 L 10 20 Z" fill="#2b2622" />
          <rect x="-16" y="-10" width="28" height="4" fill="#6b4a2f" />
          <g transform="translate(22 14)"><rect x="-8" y="-8" width="16" height="9" fill="#6b4a2f" /><circle cx="-4" cy="2" r="2.5" fill="#333" /><circle cx="4" cy="2" r="2.5" fill="#333" /><circle cx="-2" cy="-9" r="3" fill="#e0913a" /><circle cx="3" cy="-9" r="2.5" fill="#999" /></g>
        </g>
      );
    case 'farm':
      return (
        <g>
          {[0, 1, 2].map((i) => (
            <polygon key={i} points={`${-60 + i * 14},${10 + i * 7} ${-26 + i * 14},${-7 + i * 7} ${-14 + i * 14},${-1 + i * 7} ${-48 + i * 14},${16 + i * 7}`} fill={i % 2 ? '#c9a640' : '#a9c25a'} />
          ))}
          <g transform="translate(22 -2)"><IsoHouse color="#b5523b" roof="#7a3426" w={44} h={18 + level * 4} roofH={18} /></g>
        </g>
      );
    case 'mill':
      return (
        <g>
          <IsoHouse color={def.color} roof="#8a6b4a" w={46} h={h + 10} roofH={18} />
          <g transform={`translate(4 ${-h - 4})`}>
            <g className="spin">
              {[0, 90, 180, 270].map((a) => <rect key={a} x="-3" y="-34" width="6" height="34" fill="#f3ead6" stroke="#8a6b4a" transform={`rotate(${a})`} />)}
            </g>
            <circle r="4" fill="#5a4330" />
          </g>
        </g>
      );
    case 'smelter':
    case 'forge':
    case 'kitchen':
      return (
        <g>
          <IsoHouse color={def.color} roof={id === 'kitchen' ? '#8b3c2a' : '#3e3a38'} w={62} h={h} />
          <rect x="12" y={-h - 26} width="9" height="24" fill="#4a4442" />
          <circle className="smoke" cx="16" cy={-h - 32} r="6" fill="#ccc" opacity="0.6" />
          <circle className="smoke s2" cx="20" cy={-h - 40} r="5" fill="#ddd" opacity="0.5" />
          {id !== 'kitchen' && <rect x="-28" y="-6" width="12" height="8" fill="#f2a43a" opacity="0.9" />}
        </g>
      );
    case 'market':
      return (
        <g>
          <polygon points="-30,0 0,15 30,0 0,-15" fill="#a9824f" />
          <rect x="-26" y="-30" width="4" height="30" fill="#6b4a2f" /><rect x="22" y="-30" width="4" height="30" fill="#6b4a2f" />
          <polygon points="-34,-30 34,-30 28,-44 -28,-44" fill="#d9534f" />
          {[-24, -8, 8].map((x) => <polygon key={x} points={`${x},-44 ${x + 8},-44 ${x + 9},-30 ${x + 1},-30`} fill="#fff4e0" />)}
          <rect x="-20" y="-14" width="40" height="10" fill="#8a6240" />
          <circle cx="-10" cy="-16" r="4" fill="#e08a3a" /><circle cx="2" cy="-16" r="4" fill="#9ccf5f" /><circle cx="12" cy="-16" r="4" fill="#e6c14a" />
        </g>
      );
    case 'townhall':
      return (
        <g>
          <IsoHouse color={def.color} roof="#5b6fa3" w={84} h={28 + level * 10} roofH={30} />
          <line x1="0" y1={-28 - level * 10 - 30} x2="0" y2={-28 - level * 10 - 52} stroke="#5a4330" strokeWidth="2" />
          <polygon points={`0,${-28 - level * 10 - 52} 16,${-28 - level * 10 - 47} 0,${-28 - level * 10 - 42}`} fill="#d9534f" />
        </g>
      );
  }
}

function Scaffold() {
  return (
    <g stroke="#8a6b4a" strokeWidth="2.5">
      <polygon points="-34,0 0,17 34,0 0,-17" fill="#c9b48f" stroke="none" />
      {[-30, -10, 10, 30].map((x) => <line key={x} x1={x} y1={Math.abs(x) / 2 - 2} x2={x} y2={Math.abs(x) / 2 - 50} />)}
      <line x1="-32" y1="-20" x2="32" y2="-20" /><line x1="-32" y1="-40" x2="32" y2="-40" />
      <line x1="-30" y1="-2" x2="10" y2="-40" />
    </g>
  );
}

export function TownMap({ ctx, onOpen }: { ctx: Ctx; onOpen: (id: BuildingId) => void }) {
  const { town, now, me, act } = ctx;
  const order = [...BUILDINGS].sort((a, b) => PLOTS[a][0] + PLOTS[a][1] - (PLOTS[b][0] + PLOTS[b][1]));
  const minX = iso(0, N).x - TW / 2, maxX = iso(N, 0).x + TW / 2;

  const gs = goals(town, me, now);
  return (
    <div className="map-area">
      <div className="goals">
        {gs.map((g, i) => (
          <button key={i} className={`goal ${g.kind}`} onClick={() => g.open && onOpen(g.open as BuildingId)} disabled={!g.open}>
            <span>{g.icon}</span>
            <span className="goal-text">{g.text}{g.pct !== undefined && <span className="goal-bar"><span style={{ width: `${Math.max(3, Math.min(100, g.pct * 100))}%` }} /></span>}</span>
          </button>
        ))}
      </div>
      <div className="map-wrap" ref={(el) => { if (el && !el.dataset.centered) { el.dataset.centered = "1"; el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2; } }}>
      <svg className="map" viewBox={`${minX} -120 ${maxX - minX} ${N * TH + 160}`}>
        {/* ground */}
        {[...Array(N * N).keys()].map((i) => {
          const x = i % N, y = Math.floor(i / N);
          const p = iso(x, y);
          const g = (x * 7 + y * 13) % 3;
          return <polygon key={i} points={`${p.x},${p.y} ${p.x + TW / 2},${p.y + TH / 2} ${p.x},${p.y + TH} ${p.x - TW / 2},${p.y + TH / 2}`}
            fill={['#8fbf63', '#86b85b', '#97c66b'][g]} stroke="#7fae55" strokeWidth="0.5" />;
        })}
        {/* dirt paths from the town hall */}
        {BUILDINGS.filter((b) => b !== 'townhall').map((b) => {
          const a = iso(PLOTS.townhall[0] + 0.5, PLOTS.townhall[1] + 0.5), c = iso(PLOTS[b][0] + 0.5, PLOTS[b][1] + 0.5);
          return <line key={b} x1={a.x} y1={a.y} x2={c.x} y2={c.y} stroke="#cdb58a" strokeWidth="10" strokeLinecap="round" opacity="0.8" />;
        })}
        {TREES.map(([x, y], i) => {
          const p = iso(x + 0.5, y + 0.5);
          return <g key={i} transform={`translate(${p.x} ${p.y})`}><rect x="-2" y="-14" width="4" height="14" fill="#6b4a2f" /><circle cy="-22" r="12" fill="#4f8a3c" /><circle cx="-5" cy="-26" r="7" fill="#5d9c48" /></g>;
        })}

        {/* finished town projects stand around the square */}
        {PROJECT_IDS.filter((id) => isDone(town, id)).map((id) => {
          const [x, y] = PROJECT_POS[id];
          const p = iso(x, y);
          return <text key={id} x={p.x} y={p.y} fontSize="30" textAnchor="middle">{PROJECTS[id].icon}</text>;
        })}
        {/* forage spots: first to tap takes the item */}
        {forageLeft(town, now).map((id, spot) => {
          if (!id) return null;
          const p = iso(FORAGE_POS[spot][0], FORAGE_POS[spot][1]);
          return (
            <g key={`f${spot}`} transform={`translate(${p.x} ${p.y})`} className="plot forage" onClick={() => act((t) => actions.forage(t, me.id, spot, Date.now()), `Found ${item(id).icon} ${item(id).name}`)}>
              <ellipse cx="0" cy="0" rx="16" ry="8" fill="#00000018" />
              <circle cx="-6" cy="-8" r="9" fill="#5d9c48" /><circle cx="6" cy="-9" r="8" fill="#6fae4f" /><circle cx="0" cy="-15" r="8" fill="#68a64c" />
              <g className="bubble"><text y="-28" textAnchor="middle" fontSize="16">{item(id).icon}</text></g>
            </g>
          );
        })}

        {order.map((id) => {
          const b = town.buildings[id];
          const [gx, gy] = PLOTS[id];
          const p = iso(gx + 0.5, gy + 0.5);
          const lvl = effLevel(b, now);
          const building = isBuilding(b, now);
          const unlocked = isUnlocked(town, id, now);
          const pending = id === 'farm' && lvl > 0 ? farmNeeds(town, me, now) : fmtDelta(pendingProduction(b, id, now), '+');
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
              <g transform="translate(0 34)">
                <rect x="-46" y="-11" width="92" height="18" rx="9" fill="#fffaf2e6" />
                <text textAnchor="middle" fontSize="11" fontWeight="600" fill="#3b2f24">
                  {lvl === 0 && !building ? (unlocked ? `Build ${def.name}` : `${def.name} · TH ${def.requires}`) : `${def.name} ${lvl > 0 ? lvl : ''}`}
                </text>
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
      </svg>
      </div>
    </div>
  );
}
