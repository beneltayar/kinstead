// Map decorations: trees, bushes, finished town projects and the worker marker.
import type { ProjectId } from '../../../shared/game.ts';
import type { ReactElement } from 'react';
import { Box, Roof, Shadow, line } from './iso.tsx';

export function Tree({ variant = 0 }: { variant?: number }) {
  if (variant % 3 === 2) {
    // pine
    return (
      <g>
        <Shadow w={26} />
        <rect x="-2.5" y="-10" width="5" height="10" fill="#6b4a2f" {...line} strokeWidth={1} />
        {[0, 1, 2].map((i) => <polygon key={i} points={`-${14 - i * 3},${-8 - i * 10} ${14 - i * 3},${-8 - i * 10} 0,${-26 - i * 10}`} fill={['#3f7a3a', '#4a8a41', '#56984a'][i]} {...line} strokeWidth={1.1} />)}
      </g>
    );
  }
  return (
    <g>
      <Shadow w={28} />
      <rect x="-2.5" y="-14" width="5" height="14" fill="#6b4a2f" {...line} strokeWidth={1} />
      <circle cy="-24" r="13" fill="#4f8a3c" {...line} />
      <circle cx="-5" cy="-28" r="7" fill="#64a04a" />
      {variant % 3 === 1 && [[-6, -20], [5, -26], [2, -16]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2" fill="#e06a4a" />)}
    </g>
  );
}

export function Bush() {
  return (
    <g>
      <Shadow w={28} />
      <circle cx="-6" cy="-7" r="8" fill="#5d9c48" {...line} strokeWidth={1} />
      <circle cx="6" cy="-8" r="8" fill="#6fae4f" {...line} strokeWidth={1} />
      <circle cx="0" cy="-13" r="8" fill="#68a64c" {...line} strokeWidth={1} />
    </g>
  );
}

/** A tiny person (worker on the map). Hard hat in the accent colour. */
export function Worker({ color = '#3d6e9e' }: { color?: string }) {
  return (
    <g>
      <ellipse cx="0" cy="0" rx="5" ry="2" fill="#2a1e1222" />
      <rect x="-3.5" y="-10" width="7" height="9" rx="2.5" fill={color} {...line} strokeWidth={1} />
      <circle cy="-13.5" r="3.6" fill="#f1c9a0" {...line} strokeWidth={1} />
      <path d="M -4.5 -14 A 4.5 4.5 0 0 1 4.5 -14 Z" fill="#e6b13a" {...line} strokeWidth={1} />
    </g>
  );
}

const Lantern = ({ x }: { x: number }) => (
  <g transform={`translate(${x} 0)`}>
    <rect x="-1.5" y="-30" width="3" height="30" fill="#4a3a2e" />
    <rect x="-5" y="-40" width="10" height="11" rx="2" fill="#ffd25a" {...line} strokeWidth={1} />
    <circle cy="-35" r="11" fill="#ffd25a" opacity="0.25" />
  </g>
);

const Flower = ({ x, y, c }: { x: number; y: number; c: string }) => <circle cx={x} cy={y} r="3" fill={c} stroke="#fff4e0" strokeWidth="1" />;

const ART: Record<ProjectId, () => ReactElement> = {
  rail: () => (
    <g>
      <path d="M -26 6 L 26 -6 M -26 12 L 26 0" stroke="#6b4a2f" strokeWidth="2.5" />
      {[-18, -6, 6, 18].map((x) => <path key={x} d={`M ${x} 9 L ${x + 2} -1`} stroke="#8a6240" strokeWidth="3" />)}
      <Box w={18} h={10} color="#7a7268" />
    </g>
  ),
  observatory: () => (
    <g>
      <Shadow w={30} />
      <Box w={24} h={20} color="#e8dcc0" />
      <path d="M -12 -20 A 12 12 0 0 1 12 -20 Z" fill="#7a8fb0" {...line} />
      <rect x="2" y="-36" width="5" height="14" transform="rotate(30 4 -29)" fill="#4a4a5a" {...line} />
    </g>
  ),
  academy: () => (
    <g>
      <Shadow w={42} />
      <Box w={38} h={20} color="#efe6d2" />
      <polygon points="-21,-20 21,-20 0,-34" fill="#a3402c" {...line} />
      {[-12, -4, 4, 12].map((x) => <rect key={x} x={x - 1.5} y="-18" width="3" height="16" fill="#fff8ea" {...line} strokeWidth={0.8} />)}
    </g>
  ),
  well: () => (
    <g>
      <Shadow w={30} />
      <ellipse cy="-6" rx="13" ry="7" fill="#9a938a" {...line} />
      <rect x="-13" y="-14" width="26" height="8" fill="#a9a196" {...line} />
      <ellipse cy="-14" rx="13" ry="6" fill="#4a6f8e" {...line} />
      <rect x="-12" y="-36" width="3" height="22" fill="#6b4a2f" /><rect x="9" y="-36" width="3" height="22" fill="#6b4a2f" />
      <polygon points="-17,-34 17,-34 0,-46" fill="#a3402c" {...line} />
    </g>
  ),
  lanterns: () => <g><Lantern x={-10} /><Lantern x={10} /></g>,
  exchange: () => (
    <g>
      <Shadow w={40} />
      <Box w={36} h={22} color="#e8dcc0" />
      <Roof w={36} h={22} r={12} color="#c9a640" />
      <circle cx="-9" cy="-10" r="5" fill="#e6c14a" {...line} strokeWidth={1} />
    </g>
  ),
  statue: () => (
    <g>
      <Box w={24} h={10} color="#c9c1b4" />
      <g transform="translate(0 -12)">
        <rect x="-5" y="-18" width="10" height="16" rx="3" fill="#b8b0a2" {...line} />
        <circle cy="-23" r="5" fill="#b8b0a2" {...line} />
        <path d="M 5 -14 L 12 -24" stroke="#b8b0a2" strokeWidth="3.5" strokeLinecap="round" />
      </g>
    </g>
  ),
  bridge: () => (
    <g>
      <ellipse cy="2" rx="30" ry="12" fill="#6aa6d0" {...line} />
      <path d="M -26 -2 Q 0 -22 26 -2" fill="none" stroke="#8a6240" strokeWidth="8" />
      <path d="M -26 -10 Q 0 -30 26 -10" fill="none" stroke="#6b4a2f" strokeWidth="2" />
    </g>
  ),
  gardens: () => (
    <g>
      <ellipse rx="24" ry="11" fill="#7fb84e" {...line} />
      <Flower x={-12} y={-2} c="#e06a8a" /><Flower x={-2} y={-5} c="#e6c14a" /><Flower x={9} y={-1} c="#b07ad0" />
      <Flower x={-6} y={4} c="#e6c14a" /><Flower x={5} y={5} c="#e06a8a" /><Flower x={15} y={3} c="#fffaf2" />
    </g>
  ),
  clock: () => (
    <g>
      <Shadow w={22} />
      <Box w={18} h={40} color="#d8c7a6" />
      <circle cx="-4.5" cy="-30" r="5.5" fill="#fffaf2" {...line} strokeWidth={1} />
      <path d="M -4.5 -30 v -3.5 M -4.5 -30 h 2.5" stroke="#3b2f24" strokeWidth="1" />
      <Roof w={18} h={40} r={14} color="#5b6fa3" />
    </g>
  ),
  fireworks: () => (
    <g transform="translate(0 -50)" className="firework">
      {[0, 45, 90, 135, 180, 225, 270, 315].map((a, i) => (
        <line key={a} x1="0" y1="0" x2="0" y2="-16" stroke={['#e6c14a', '#e06a8a', '#6aa6d0'][i % 3]} strokeWidth="3" strokeLinecap="round" transform={`rotate(${a})`} />
      ))}
    </g>
  ),
};

export function ProjectArt({ id }: { id: ProjectId }) {
  return ART[id]();
}
