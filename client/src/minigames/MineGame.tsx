// Side-view dig-down mine. Dig with arrows/WASD or by tapping a tile next to the miner.
// Swings and steps are on cooldowns (upgradeable); hold a direction to keep going. Timed runs.
import { useEffect, useRef, useState } from 'react';
import { TIERS, fmtDelta, mineRunSeconds, moveCooldownMs, pickaxePower, swingCooldownMs, toolBonus, type Delta, type RunResult } from '../../../shared/game.ts';

const W = 14;
const H = 90;
const T = 32; // tile px
const VIEW_ROWS = 12;
const SURFACE = 3;

enum Tile { Air, Dirt, Stone, Ore, Gem, Wall, Hard }
const HP: Record<Tile, number> = { [Tile.Air]: 0, [Tile.Dirt]: 1, [Tile.Stone]: 2, [Tile.Ore]: 3, [Tile.Gem]: 5, [Tile.Wall]: Infinity, [Tile.Hard]: 4 };
const LOOT: Partial<Record<Tile, keyof Delta>> = { [Tile.Stone]: 'stone', [Tile.Hard]: 'stone', [Tile.Ore]: 'ore', [Tile.Gem]: 'gems' };

function rand(x: number, y: number, s = 0) {
  const n = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453;
  return n - Math.floor(n);
}

function generate(tier: number, seed: number, maxDepth: number): Tile[][] {
  const floor = Math.min(H - 1, SURFACE + maxDepth); // bedrock: upgrade the Mine to dig deeper
  const g: Tile[][] = [];
  for (let y = 0; y < H; y++) {
    const row: Tile[] = [];
    for (let x = 0; x < W; x++) {
      const d = y - SURFACE + tier * 20; // effective depth
      const r = rand(x, y, seed);
      let t: Tile;
      if (y < SURFACE) t = Tile.Air;
      else if (x === 0 || x === W - 1 || y >= floor) t = Tile.Wall;
      else if (y - SURFACE < 3 && tier === 0) t = Tile.Dirt;
      else if (d > 10 && rand(x >> 1, y >> 1, seed + 9) < 0.07) t = Tile.Air; // caves
      else if (d > 18 && r < 0.006 + d * 0.0004) t = Tile.Gem;
      else if (r < Math.min(0.32, 0.07 + d * 0.004) + (rand(x, y, seed + 3) < 0.3 ? 0.08 : 0)) t = Tile.Ore;
      else if (d > 25 && r > 0.75) t = Tile.Hard;
      else t = d < 4 && r > 0.6 ? Tile.Dirt : Tile.Stone;
      row.push(t);
    }
    g.push(row);
  }
  g[SURFACE][Math.floor(W / 2)] = Tile.Dirt;
  return g;
}

const COLORS: Record<Tile, [string, string]> = {
  [Tile.Air]: ['#2a211b', '#2a211b'],
  [Tile.Dirt]: ['#8a5a3b', '#74492f'],
  [Tile.Stone]: ['#7d7a78', '#6a6765'],
  [Tile.Ore]: ['#7d7a78', '#e08a3a'],
  [Tile.Gem]: ['#5c5a66', '#b46cf0'],
  [Tile.Wall]: ['#2f2c2b', '#252322'],
  [Tile.Hard]: ['#56535a', '#47444b'],
};

interface Props { tier: number; pick: number; swing: number; stride: number; depth: number; level: number; onDone: (r: RunResult) => void }

type Dir = [number, number];
const KEY_DIRS: Record<string, Dir> = { arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0], arrowdown: [0, 1], s: [0, 1], arrowup: [0, -1], w: [0, -1] };

export function MineGame({ tier, pick, swing, stride, depth: maxDepth, level, onDone }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const runSeconds = mineRunSeconds(level);
  const swingMs = swingCooldownMs(swing);
  const moveMs = moveCooldownMs(stride);
  const s = useRef({
    grid: generate(tier, Math.floor(Math.random() * 1000), maxDepth),
    dmg: new Map<string, number>(),
    ladders: new Set<string>(),
    px: Math.floor(W / 2), py: SURFACE - 1,
    camY: 0,
    facing: 1,
    swing: 0,
    nextSwing: 0, nextMove: 0, // cooldowns (performance.now ms)
    held: null as Dir | null, // direction held down: repeats as cooldowns allow
    endsAt: performance.now() + runSeconds * 1000,
    over: false,
    particles: [] as { x: number; y: number; vx: number; vy: number; c: string; life: number }[],
  });
  const [left, setLeft] = useState(runSeconds);
  const [raw, setRaw] = useState<Record<string, number>>({});
  const [xp, setXp] = useState(0);
  const [depth, setDepth] = useState(0);
  const depthRef = useRef(0);
  const leftRef = useRef(runSeconds);

  const mult = TIERS[tier].rewardMult * toolBonus(pick);
  const gain = (): Delta => Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Math.floor(v * mult)]));
  const finish = () => onDone({ gain: gain(), cost: {}, xp: Math.floor(xp * TIERS[tier].xpMult) });

  const solid = (x: number, y: number) => s.current.grid[y]?.[x] !== Tile.Air;

  /** Step or swing toward (dx, dy) if that action's cooldown is ready. */
  const act = (dx: number, dy: number) => {
    const st = s.current;
    const now = performance.now();
    if (st.over) return;
    const tx = st.px + dx, ty = st.py + dy;
    if (dx) st.facing = dx;
    const t = st.grid[ty]?.[tx];
    if (t === undefined || t === Tile.Wall) return;
    if (t === Tile.Air) {
      if (now < st.nextMove) return;
      st.nextMove = now + moveMs;
      // up places a ladder as you climb
      if (dy === -1) st.ladders.add(`${st.px},${st.py}`);
      st.px = tx; st.py = ty;
      if (dy === -1) st.ladders.add(`${tx},${ty}`);
      return;
    }
    if (now < st.nextSwing) return;
    st.nextSwing = now + swingMs;
    st.swing = 6;
    const key = `${tx},${ty}`;
    const d = (st.dmg.get(key) ?? 0) + pickaxePower(pick);
    if (d >= HP[t]) {
      st.grid[ty][tx] = Tile.Air;
      st.nextMove = Math.max(st.nextMove, now + moveMs); // stepping into the hole is a separate, later tick
      st.dmg.delete(key);
      const loot = LOOT[t];
      if (loot) setRaw((r) => ({ ...r, [loot]: (r[loot] ?? 0) + 1 }));
      setXp((x) => x + HP[t]);
      for (let i = 0; i < 8; i++)
        st.particles.push({ x: tx * T + T / 2, y: ty * T + T / 2, vx: (Math.random() - 0.5) * 4, vy: -Math.random() * 4, c: COLORS[t][1], life: 30 });
    } else st.dmg.set(key, d);
  };

  // keyboard: hold a direction to keep moving / digging
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const dir = KEY_DIRS[e.key.toLowerCase()];
      if (!dir) return;
      e.preventDefault();
      if (!e.repeat) { s.current.held = dir; act(...dir); }
    };
    const up = (e: KeyboardEvent) => {
      const dir = KEY_DIRS[e.key.toLowerCase()];
      if (dir && s.current.held?.[0] === dir[0] && s.current.held?.[1] === dir[1]) s.current.held = null;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // game loop: gravity + render
  useEffect(() => {
    const ctx = canvas.current!.getContext('2d')!;
    let raf = 0, frame = 0;
    const loop = () => {
      const st = s.current;
      frame++;
      const tnow = performance.now();
      if (st.held) act(...st.held);
      const secs = Math.max(0, Math.ceil((st.endsAt - tnow) / 1000));
      if (secs !== leftRef.current) { leftRef.current = secs; setLeft(secs); }
      if (secs === 0) st.over = true;
      // gravity every few frames
      if (frame % 5 === 0 && tnow >= st.nextMove && !solid(st.px, st.py + 1) && !st.ladders.has(`${st.px},${st.py}`)) st.py++;
      const dep = Math.max(0, st.py - SURFACE + 1);
      if (dep !== depthRef.current) { depthRef.current = dep; setDepth(dep); }
      const targetCam = Math.max(0, Math.min(H - VIEW_ROWS, st.py - 5)) * T;
      st.camY += (targetCam - st.camY) * 0.15;
      if (st.swing > 0) st.swing--;

      ctx.save();
      ctx.clearRect(0, 0, W * T, VIEW_ROWS * T);
      // sky
      const sky = ctx.createLinearGradient(0, 0, 0, SURFACE * T);
      sky.addColorStop(0, '#9fd3f0'); sky.addColorStop(1, '#d8efe0');
      ctx.translate(0, -Math.round(st.camY));
      ctx.fillStyle = sky; ctx.fillRect(0, 0, W * T, SURFACE * T);

      const y0 = Math.floor(st.camY / T), y1 = Math.min(H, y0 + VIEW_ROWS + 1);
      for (let y = y0; y < y1; y++) for (let x = 0; x < W; x++) {
        const t = st.grid[y][x];
        if (y < SURFACE && t === Tile.Air) continue;
        const [base, spot] = COLORS[t];
        ctx.fillStyle = base; ctx.fillRect(x * T, y * T, T, T);
        if (t === Tile.Air) continue;
        // speckles
        for (let i = 0; i < (t === Tile.Ore || t === Tile.Gem ? 5 : 4); i++) {
          ctx.fillStyle = spot;
          const sx = rand(x, y, i) * (T - 6), sy = rand(y, x, i + 5) * (T - 6);
          const sz = t === Tile.Ore || t === Tile.Gem ? 6 : 4;
          if (t === Tile.Gem) { ctx.beginPath(); ctx.moveTo(x * T + sx + 3, y * T + sy); ctx.lineTo(x * T + sx + 6, y * T + sy + 3); ctx.lineTo(x * T + sx + 3, y * T + sy + 6); ctx.lineTo(x * T + sx, y * T + sy + 3); ctx.fill(); }
          else ctx.fillRect(x * T + sx, y * T + sy, sz, sz);
        }
        if (y === SURFACE && (t === Tile.Dirt || t === Tile.Stone)) { ctx.fillStyle = '#6fae4f'; ctx.fillRect(x * T, y * T, T, 6); }
        ctx.strokeStyle = '#00000022'; ctx.strokeRect(x * T + 0.5, y * T + 0.5, T - 1, T - 1);
        const dmg = st.dmg.get(`${x},${y}`);
        if (dmg) { // cracks
          ctx.strokeStyle = '#1b1512'; ctx.lineWidth = 2; ctx.beginPath();
          const k = dmg / HP[t];
          ctx.moveTo(x * T + 6, y * T + 6); ctx.lineTo(x * T + T / 2, y * T + T / 2);
          if (k > 0.3) { ctx.lineTo(x * T + T - 8, y * T + 10); ctx.moveTo(x * T + T / 2, y * T + T / 2); ctx.lineTo(x * T + 10, y * T + T - 6); }
          if (k > 0.6) { ctx.moveTo(x * T + T / 2, y * T + T / 2); ctx.lineTo(x * T + T - 6, y * T + T - 8); }
          ctx.stroke(); ctx.lineWidth = 1;
        }
      }
      // ladders
      ctx.strokeStyle = '#b5874f'; ctx.lineWidth = 3;
      for (const l of st.ladders) {
        const [x, y] = l.split(',').map(Number);
        ctx.beginPath(); ctx.moveTo(x * T + 8, y * T); ctx.lineTo(x * T + 8, y * T + T); ctx.moveTo(x * T + T - 8, y * T); ctx.lineTo(x * T + T - 8, y * T + T);
        for (let i = 6; i < T; i += 9) { ctx.moveTo(x * T + 8, y * T + i); ctx.lineTo(x * T + T - 8, y * T + i); }
        ctx.stroke();
      }
      ctx.lineWidth = 1;
      // miner
      const mx = st.px * T, my = st.py * T;
      ctx.fillStyle = '#3d5a80'; ctx.fillRect(mx + 9, my + 14, 14, 12); // body
      ctx.fillStyle = '#2b2b2b'; ctx.fillRect(mx + 10, my + 26, 5, 6); ctx.fillRect(mx + 17, my + 26, 5, 6); // legs
      ctx.fillStyle = '#f1c59b'; ctx.fillRect(mx + 10, my + 5, 12, 10); // head
      ctx.fillStyle = '#e0b030'; ctx.fillRect(mx + 8, my + 2, 16, 5); // helmet
      ctx.fillStyle = '#fff7b0'; ctx.fillRect(mx + (st.facing > 0 ? 21 : 7), my + 3, 4, 3); // lamp
      ctx.fillStyle = '#222'; ctx.fillRect(mx + (st.facing > 0 ? 18 : 12), my + 9, 2, 2); // eye
      ctx.save(); // pickaxe
      ctx.translate(mx + (st.facing > 0 ? 24 : 8), my + 18);
      ctx.rotate((st.facing > 0 ? 1 : -1) * (st.swing > 0 ? 0.9 : -0.3));
      ctx.fillStyle = '#7a5230'; ctx.fillRect(-1, -12, 3, 14);
      ctx.fillStyle = '#c0c4c8'; ctx.fillRect(-6, -14, 14, 3);
      ctx.restore();
      // particles
      st.particles = st.particles.filter((p) => p.life-- > 0);
      for (const p of st.particles) { p.x += p.vx; p.y += p.vy; p.vy += 0.3; ctx.fillStyle = p.c; ctx.fillRect(p.x, p.y, 3, 3); }
      // darkness with lamp light
      const dark = Math.min(0.88, Math.max(0, (st.py - SURFACE - 1) * 0.08 + tier * 0.3));
      if (dark > 0) {
        const g = ctx.createRadialGradient(mx + T / 2, my + T / 2, 40, mx + T / 2, my + T / 2, 170);
        g.addColorStop(0, 'rgba(10,6,4,0)'); g.addColorStop(1, `rgba(10,6,4,${dark})`);
        ctx.fillStyle = g; ctx.fillRect(0, st.camY, W * T, VIEW_ROWS * T);
      }
      ctx.restore();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const r = canvas.current!.getBoundingClientRect();
    const st = s.current;
    const x = Math.floor(((e.clientX - r.left) / r.width) * W);
    const y = Math.floor((((e.clientY - r.top) / r.height) * VIEW_ROWS * T + st.camY) / T);
    const dx = x - st.px, dy = y - st.py;
    if (Math.abs(dx) + Math.abs(dy) === 1) act(dx, dy);
    else if (dy === 0 && dx !== 0) act(Math.sign(dx), 0);
    else if (dx === 0 && dy !== 0) act(0, Math.sign(dy));
  };

  const out = gain();
  const hold = (d: Dir | null) => { s.current.held = d; if (d) act(...d); };
  const DBtn = ({ d, label }: { d: Dir; label: string }) => (
    <button onPointerDown={(e) => { e.preventDefault(); hold(d); }} onPointerUp={() => hold(null)} onPointerLeave={() => hold(null)} onPointerCancel={() => hold(null)}>{label}</button>
  );
  return (
    <div className="game mine">
      <div className="game-hud">
        <span>⏱ {left}s</span>
        <span>⬇ {depth}m</span>
        <span>💪 {swingMs}ms · 🥾 {moveMs}ms</span>
        <span>{fmtDelta(out, '+') || 'no loot yet'}</span>
      </div>
      <canvas ref={canvas} width={W * T} height={VIEW_ROWS * T} onClick={onClick} className="mine-canvas" />
      <div className="dpad">
        <DBtn d={[0, -1]} label="▲" />
        <div><DBtn d={[-1, 0]} label="◀" /><DBtn d={[0, 1]} label="▼" /><DBtn d={[1, 0]} label="▶" /></div>
      </div>
      {left <= 0 && <p className="good">Time's up! Haul your loot home.</p>}
      <button className="big" onClick={finish}>Leave mine {fmtDelta(out, '+')}</button>
      <p className="hint">Hold arrows / WASD (or the pad) to keep digging. Dig up to place ladders.</p>
    </div>
  );
}
