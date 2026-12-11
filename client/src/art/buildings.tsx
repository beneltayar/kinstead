// Map building art. Each building grows visibly with its level (1–5).
import type { BuildingId } from '../../../shared/game.ts';
import { Box, House, Panel, Roof, Shadow, line, shade } from './iso.tsx';

function Chimney({ x, y, smoke = true }: { x: number; y: number; smoke?: boolean }) {
  return (
    <g>
      <rect x={x - 5} y={y - 18} width="10" height="20" fill="#7a6a62" {...line} />
      <rect x={x - 6.5} y={y - 21} width="13" height="4" fill="#5a4e48" {...line} />
      {smoke && <><circle className="smoke" cx={x} cy={y - 28} r="6" fill="#eee6da" opacity="0.6" />
        <circle className="smoke s2" cx={x + 3} cy={y - 36} r="5" fill="#f4eee4" opacity="0.5" /></>}
    </g>
  );
}

function Flag({ x, y, color = '#d9534f' }: { x: number; y: number; color?: string }) {
  return (
    <g>
      <line x1={x} y1={y} x2={x} y2={y - 24} stroke="#5a4330" strokeWidth="2" />
      <path d={`M ${x} ${y - 24} q 8 -3 16 1 q -8 4 -16 7 z`} fill={color} {...line} strokeWidth={1} />
    </g>
  );
}

function Crate({ x, y, s = 10 }: { x: number; y: number; s?: number }) {
  return <g transform={`translate(${x} ${y})`}><Box w={s * 1.6} h={s} color="#b08050" /></g>;
}

function TownHall({ level }: { level: number }) {
  const h = 30 + level * 6;
  return (
    <g>
      <Shadow w={96} />
      {level >= 4 && <g transform="translate(-34 4)"><House w={40} h={26} wall="#e8dcc0" roof="#4d5f91" r={14} door={false} /></g>}
      <House w={78} h={h} wall="#efe3c8" roof="#5b6fa3" r={26} />
      {level >= 4 && <g transform="translate(34 4)"><House w={40} h={26} wall="#e8dcc0" roof="#4d5f91" r={14} door={false} /></g>}
      {/* steps + columns at the door */}
      <Panel side="L" w={78} u={0.12} du={0.36} v={-2} dv={4} fill="#c9b48f" />
      {level >= 2 && (
        <g transform={`translate(4 ${-h - 22})`}>
          <Box w={22} h={18 + level * 3} color="#efe3c8" />
          <circle cx="-5" cy={-9 - level * 1.5} r="4.5" fill="#fffaf2" {...line} />
          <Roof w={22} h={18 + level * 3} r={14} color="#5b6fa3" />
          <Flag x={0} y={-30 - level * 3} color={level >= 5 ? '#e6c14a' : '#d9534f'} />
        </g>
      )}
      {level === 1 && <Flag x={4} y={-h - 30} />}
    </g>
  );
}

function Mine({ level }: { level: number }) {
  const t = 40 + level * 6;
  return (
    <g>
      <Shadow w={100} />
      <path d={`M -52 8 Q -40 ${-t * 0.6} -12 ${-t} Q 4 ${-t - 8} 18 ${-t + 4} Q 44 ${-t * 0.5} 52 8 Q 0 30 -52 8`} fill="#9a938a" {...line} />
      <path d={`M -36 0 Q -22 ${-t * 0.6} -6 ${-t * 0.85}`} stroke="#b9b2a8" strokeWidth="6" fill="none" strokeLinecap="round" />
      {level >= 3 && <path d={`M -12 ${-t} Q 4 ${-t - 8} 18 ${-t + 4} L 10 ${-t + 8} Q 2 ${-t + 2} -6 ${-t + 6} Z`} fill="#f4f1ea" />}
      {/* tunnel with timber frame */}
      <path d="M -16 18 L -16 -4 Q -3 -20 10 -4 L 10 22 Z" fill="#241e1a" {...line} />
      <path d="M -19 19 L -19 -10 L 13 -10 L 13 23" fill="none" stroke="#7a5233" strokeWidth="5" />
      <path d="M -19 19 L -19 -10 L 13 -10 L 13 23" fill="none" stroke={line.stroke} strokeWidth="1" />
      {level >= 2 && <circle cx="16" cy="-14" r="3.5" fill="#ffd25a" stroke="#a36a1d" />}
      {/* rails + cart */}
      <path d="M -3 22 L 26 38 M 7 18 L 36 33" stroke="#6b5040" strokeWidth="2" />
      <g transform="translate(26 22)">
        <polygon points="-11,-9 11,-9 8,3 -8,3" fill="#7a5233" {...line} />
        <circle cx="-5" cy="4" r="3" fill="#333" /><circle cx="5" cy="4" r="3" fill="#333" />
        <circle cx="-4" cy="-10" r="4" fill="#e0913a" {...line} strokeWidth={1} />
        <circle cx="3" cy="-11" r="3.5" fill={level >= 4 ? '#e6c14a' : '#a8a8a8'} {...line} strokeWidth={1} />
      </g>
      {level >= 5 && <g transform="translate(-34 12)"><Crate x={0} y={0} /><Crate x={10} y={6} /></g>}
    </g>
  );
}

function Farm({ level }: { level: number }) {
  const rows = Math.min(5, 2 + level);
  return (
    <g>
      {[...Array(rows).keys()].map((i) => (
        <g key={i} transform={`translate(${-58 + i * 12} ${12 + i * 6})`}>
          <polygon points="0,0 34,-17 44,-12 10,5" fill="#8a6240" {...line} strokeWidth={1} />
          {[0, 1, 2].map((k) => <circle key={k} cx={10 + k * 10} cy={-3 - k * 5} r="4" fill={i % 2 ? '#e6c14a' : '#7fb84e'} />)}
        </g>
      ))}
      <g transform="translate(24 -4)">
        <Shadow w={48} />
        <House w={46} h={18 + level * 4} wall="#c0573e" roof="#7a3426" r={18}>
          <polygon points={`-12,${-6 - level * 2} -4,${-2 - level * 2} -4,${-14 - level * 2} -12,${-18 - level * 2}`} fill="#fffaf2" {...line} strokeWidth={1} />
        </House>
        {level >= 3 && (
          <g transform="translate(30 6)">
            <rect x="-7" y={-24 - level * 3} width="14" height={24 + level * 3} rx="2" fill="#d8cfc0" {...line} />
            <path d={`M -8 ${-24 - level * 3} Q 0 ${-34 - level * 3} 8 ${-24 - level * 3} Z`} fill="#7a3426" {...line} />
          </g>
        )}
      </g>
    </g>
  );
}

function Mill({ level }: { level: number }) {
  const h = 34 + level * 8, blade = 30 + level * 3;
  return (
    <g>
      <Shadow w={56} />
      <House w={46} h={h} wall="#ead7b0" roof="#8a6b4a" r={18} />
      <g transform={`translate(-8 ${-h + 2})`}>
        <g className="spin">
          {[0, 90, 180, 270].map((a) => (
            <g key={a} transform={`rotate(${a})`}>
              <line x1="0" y1="0" x2="0" y2={-blade} stroke="#6b4a2f" strokeWidth="2.5" />
              <rect x="1" y={-blade} width="9" height={blade - 8} fill="#f6efe3" {...line} strokeWidth={1} />
            </g>
          ))}
        </g>
        <circle r="5" fill="#5a4330" {...line} />
      </g>
      {level >= 2 && <g transform="translate(26 10)"><Box w={18} h={10} color="#efe3c8" /></g>}
      {level >= 4 && <g transform="translate(-30 14)"><Box w={16} h={9} color="#efe3c8" /></g>}
    </g>
  );
}

function Workshop({ id, level }: { id: 'smelter' | 'forge' | 'kitchen'; level: number }) {
  const h = 22 + level * 6;
  const look = {
    smelter: { wall: '#b58b6a', roof: '#4a4442' },
    forge: { wall: '#8e8a86', roof: '#3e3a38' },
    kitchen: { wall: '#f0d9b5', roof: '#a3402c' },
  }[id];
  return (
    <g>
      <Shadow w={70} />
      <House w={62} h={h} wall={look.wall} roof={look.roof} r={20}>
        <Chimney x={18} y={-h - 4} />
        {level >= 3 && <Chimney x={-14} y={-h - 10} smoke={id !== 'kitchen'} />}
      </House>
      {id !== 'kitchen' && <Panel side="R" w={62} u={0.12} du={0.28} v={2} dv={10} fill="#f2a43a" />}
      {id === 'smelter' && level >= 2 && <g transform="translate(-36 10)"><Box w={14} h={8} color="#777" top="#e0913a" /></g>}
      {id === 'forge' && level >= 2 && (
        <g transform="translate(-38 12)"><polygon points="-8,0 8,0 6,-6 10,-9 -10,-9 -6,-6" fill="#3a3a3a" {...line} /></g>
      )}
      {id === 'kitchen' && level >= 2 && (
        <g transform="translate(-36 10)">
          <polygon points="-10,-12 10,-12 6,-20 -6,-20" fill="#d9534f" {...line} strokeWidth={1} />
          <rect x="-8" y="-12" width="16" height="10" fill="#8a6240" {...line} strokeWidth={1} />
        </g>
      )}
      {level >= 5 && <Crate x={34} y={14} s={8} />}
    </g>
  );
}

function Market({ level }: { level: number }) {
  const stalls = Math.min(3, 1 + Math.floor(level / 2));
  const colors = ['#d9534f', '#3d6e9e', '#4f8a3c'];
  return (
    <g>
      <polygon points="-44,4 0,26 44,4 0,-18" fill="#d8c29a" {...line} strokeWidth={1} />
      {[...Array(stalls).keys()].map((i) => {
        const [x, y] = [[0, 0], [-24, 10], [24, 10]][i];
        return (
          <g key={i} transform={`translate(${x} ${y})`}>
            <rect x="-17" y="-28" width="3" height="28" fill="#6b4a2f" /><rect x="14" y="-28" width="3" height="28" fill="#6b4a2f" />
            <rect x="-15" y="-12" width="30" height="10" fill="#8a6240" {...line} strokeWidth={1} />
            <circle cx="-8" cy="-14" r="3.5" fill="#e08a3a" /><circle cx="0" cy="-14" r="3.5" fill="#9ccf5f" /><circle cx="8" cy="-14" r="3.5" fill="#e6c14a" />
            <polygon points="-20,-28 20,-28 15,-40 -15,-40" fill={colors[i]} {...line} strokeWidth={1.2} />
            {[-14, -2, 10].map((sx) => <polygon key={sx} points={`${sx},-40 ${sx + 5},-40 ${sx + 6},-28 ${sx + 1},-28`} fill="#fff4e0" opacity="0.9" />)}
          </g>
        );
      })}
      {level >= 2 && <Crate x={-36} y={0} s={8} />}
      {level >= 4 && <g transform="translate(30 -6)"><Box w={14} h={10} color="#c9a640" /></g>}
    </g>
  );
}

export function BuildingArt({ id, level }: { id: BuildingId; level: number }) {
  switch (id) {
    case 'townhall': return <TownHall level={level} />;
    case 'mine': return <Mine level={level} />;
    case 'farm': return <Farm level={level} />;
    case 'mill': return <Mill level={level} />;
    case 'market': return <Market level={level} />;
    case 'smelter': case 'forge': case 'kitchen': return <Workshop id={id} level={level} />;
  }
}

/** Construction site: timber scaffold over a dirt pad. */
export function Scaffold() {
  return (
    <g>
      <polygon points="-36,0 0,18 36,0 0,-18" fill="#c9a77a" {...line} />
      <g stroke="#8a6b4a" strokeWidth="3" strokeLinecap="round">
        {[-30, -10, 10, 30].map((x) => <line key={x} x1={x} y1={Math.abs(x) / 2 - 2} x2={x} y2={Math.abs(x) / 2 - 52} />)}
        <line x1="-32" y1="-20" x2="32" y2="-20" /><line x1="-32" y1="-42" x2="32" y2="-42" />
        <line x1="-30" y1="-4" x2="10" y2="-42" />
      </g>
      <rect x="-24" y="2" width="20" height="5" fill={shade('#b08050', 1)} {...line} strokeWidth={1} transform="rotate(-8)" />
      <Crate x={22} y={6} s={8} />
    </g>
  );
}
