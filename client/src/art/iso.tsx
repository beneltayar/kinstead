// Isometric drawing primitives (2:1). Everything is centred on (0,0) at the front of the base.
// Bold ink outlines keep shapes readable when the map is small on a phone.
import type { ReactNode } from 'react';

export const INK = '#3b2f24';
export const line = { stroke: INK, strokeWidth: 1.4, strokeLinejoin: 'round' as const };

export function shade(hex: string, f: number) {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * f)));
  return `rgb(${c(n >> 16)}, ${c((n >> 8) & 255)}, ${c(n & 255)})`;
}

const pts = (p: [number, number][]) => p.map((q) => q.join(',')).join(' ');

/** Box with a diamond footprint `w` wide; base diamond spans y -w/4..w/4 around 0. */
export function Box({ w, h, color, top }: { w: number; h: number; color: string; top?: string }) {
  const a = w / 2, b = w / 4;
  return (
    <g {...line}>
      <polygon points={pts([[-a, 0], [0, b], [0, b - h], [-a, -h]])} fill={color} />
      <polygon points={pts([[a, 0], [0, b], [0, b - h], [a, -h]])} fill={shade(color, 0.78)} />
      <polygon points={pts([[0, -b - h], [a, -h], [0, b - h], [-a, -h]])} fill={top ?? shade(color, 1.12)} />
    </g>
  );
}

/** Gable roof sitting on a box of width w and height h. Ridge runs back-left → front-right. */
export function Roof({ w, h, r, color }: { w: number; h: number; r: number; color: string }) {
  const a = w / 2 + 3, b = w / 4 + 1.5, y = -h;
  const A: [number, number] = [-a / 2, y - b / 2 - r], B: [number, number] = [a / 2, y + b / 2 - r];
  return (
    <g {...line}>
      <polygon points={pts([[0, y - b], [a, y], B, A])} fill={shade(color, 0.7)} />
      <polygon points={pts([[0, y + b], [a, y], B])} fill={shade(color, 0.85)} />
      <polygon points={pts([[-a, y], [0, y + b], B, A])} fill={color} />
      <line x1={A[0]} y1={A[1]} x2={B[0]} y2={B[1]} stroke={shade(color, 1.3)} strokeWidth="2" />
    </g>
  );
}

/** A point on the left (u from left corner → front) or right (u from front → right corner) wall. */
export function wall(side: 'L' | 'R', w: number, u: number, v: number): [number, number] {
  const a = w / 2, b = w / 4;
  return side === 'L' ? [-a + u * a, u * b - v] : [u * a, b - u * b - v];
}

/** Window/door parallelogram on a wall: from u..u+du, v..v+dv. */
export function Panel({ side, w, u, du, v, dv, fill = '#ffd98a' }: { side: 'L' | 'R'; w: number; u: number; du: number; v: number; dv: number; fill?: string }) {
  const p = [wall(side, w, u, v), wall(side, w, u + du, v), wall(side, w, u + du, v + dv), wall(side, w, u, v + dv)];
  return <polygon points={pts(p)} fill={fill} {...line} strokeWidth={1.1} />;
}

/** House: box + roof + door + a row of windows per floor (floors = height / 18). */
export function House({ w, h, wall: wc, roof, r = 20, door = true, children }: { w: number; h: number; wall: string; roof: string; r?: number; door?: boolean; children?: ReactNode }) {
  const floors = Math.max(1, Math.floor(h / 18));
  return (
    <g>
      <Box w={w} h={h} color={wc} />
      {[...Array(floors).keys()].map((f) => (
        <g key={f}>
          {(f > 0 || !door) && <Panel side="L" w={w} u={0.2} du={0.18} v={f * 18 + 6} dv={9} />}
          <Panel side="L" w={w} u={0.6} du={0.18} v={f * 18 + 6} dv={9} />
          <Panel side="R" w={w} u={0.4} du={0.22} v={f * 18 + 6} dv={9} fill="#e8b96a" />
        </g>
      ))}
      {door && <Panel side="L" w={w} u={0.2} du={0.2} v={0} dv={14} fill="#6b4a2f" />}
      <Roof w={w} h={h} r={r} color={roof} />
      {children}
    </g>
  );
}

/** Soft shadow under a footprint. */
export const Shadow = ({ w }: { w: number }) => <ellipse cx="0" cy="2" rx={w * 0.58} ry={w * 0.3} fill="#2a1e1222" />;
