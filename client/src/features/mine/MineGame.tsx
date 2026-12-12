// Side-view dig-down mine (rendering + input). Rules live in shared/features/mine/engine.ts.
// Hold a direction to keep digging; climb back to the cart to bank loot before your energy runs out.
import { useEffect, useRef, useState } from 'react';
import { depthDrain, fmtDelta, fmtItems, item, type RunResult } from '../../../../shared/game.ts';
import {
  GAS_ENERGY, HP, VEIN_SIZE, MINE_H as H, MINE_W as W, STATION_X, SURFACE, Tile, act as mineAct, createRun, eatSnack, depthOf, rand, runResult, runValue, tick,
  type MineParams,
} from '../../../../shared/features/mine/engine.ts';

const T = 32; // tile px
const VIEW_ROWS = 12;

const COLORS: Record<Tile, [string, string]> = {
  [Tile.Air]: ['#2a211b', '#2a211b'],
  [Tile.Dirt]: ['#8a5a3b', '#74492f'],
  [Tile.Stone]: ['#7d7a78', '#6a6765'],
  [Tile.Ore]: ['#7d7a78', '#e08a3a'],
  [Tile.Gem]: ['#5c5a66', '#b46cf0'],
  [Tile.Wall]: ['#2f2c2b', '#252322'],
  [Tile.Hard]: ['#56535a', '#47444b'],
  [Tile.Chest]: ['#7d7a78', '#c8902f'],
  [Tile.Gas]: ['#6f7a66', '#9fd36a'],
};

/** Rock gets darker and stranger every 15m — you can see how deep you are. */
const LAYERS = ['#7d7a78', '#6d6f7d', '#5f5a75', '#4f4566', '#3f3550'];

type Dir = [number, number];
const DIR_NAMES: Record<string, string> = { '▲': 'Climb up', '▼': 'Dig down', '◀': 'Go left', '▶': 'Go right' };
const KEY_DIRS: Record<string, Dir> = { arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0], arrowdown: [0, 1], s: [0, 1], arrowup: [0, -1], w: [0, -1] };

/** record: your deepest dive so far (m), shown as a target. */
interface Props extends MineParams { record: number; onDone: (r: RunResult) => void }

/** A little haptic feedback on phones that support it (Android; iPhones ignore it). */
const buzz = (p: number | number[]) => navigator.vibrate?.(p);

export function MineGame({ onDone, record, ...params }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const run = useRef(createRun(params, performance.now()));
  const view = useRef({
    camY: 0, swing: 0,
    held: null as Dir | null,
    particles: [] as { x: number; y: number; vx: number; vy: number; c: string; life: number }[],
  });
  const snapshot = () => {
    const r = run.current;
    return { energy: r.energy, depth: depthOf(r), carried: { ...r.carried }, banked: { ...r.banked }, failed: r.failed, lost: { ...r.lost } };
  };
  const [hud, setHud] = useState(snapshot);
  const shownEnergy = useRef(hud.energy);
  const shownDepth = useRef(0);
  const veinHit = useRef(false);
  const sync = () => {
    shownEnergy.current = run.current.energy; shownDepth.current = depthOf(run.current); setHud(snapshot());
    if (!veinHit.current && params.vein !== undefined && shownDepth.current >= params.vein) { veinHit.current = true; flashMsg('🟠 You hit the rich vein — ore everywhere!'); }
  };

  const doAct = (dx: number, dy: number) => {
    const res = mineAct(run.current, dx, dy, performance.now());
    if (res?.kind !== 'swing') return;
    view.current.swing = 6;
    if (res.broke) {
      const { x, y, tile } = res.broke;
      if (tile === Tile.Ore || tile === Tile.Gem || res.found) buzz(tile === Tile.Gem || res.found ? 40 : 15);
      for (let i = 0; i < 8; i++)
        view.current.particles.push({ x: x * T + T / 2, y: y * T + T / 2, vx: (Math.random() - 0.5) * 4, vy: -Math.random() * 4, c: COLORS[tile][1], life: 30 });
      if (res.gas) flashMsg(`💨 Gas pocket! −${GAS_ENERGY} energy. Watch for greenish rock.`);
      if (res.found) flashMsg(`Found ${item(res.found).icon} ${item(res.found).name}! Deposit it to keep it.`);
      if (res.bagFull) flashMsg('📦 Your bag is full — the chest crumbles.');
      sync();
    }
  };
  const finish = () => onDone(runResult(run.current));
  const [msg, setMsg] = useState('');
  const flashMsg = (m: string) => { setMsg(m); setTimeout(() => setMsg(''), 2500); };
  const eat = () => { if (eatSnack(run.current)) { flashMsg('🥪 +energy'); sync(); } };

  // keyboard: hold a direction to keep moving / digging
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const dir = KEY_DIRS[e.key.toLowerCase()];
      if (!dir) return;
      e.preventDefault();
      if (!e.repeat) { view.current.held = dir; doAct(...dir); }
    };
    const up = (e: KeyboardEvent) => {
      const dir = KEY_DIRS[e.key.toLowerCase()];
      const h = view.current.held;
      if (dir && h?.[0] === dir[0] && h?.[1] === dir[1]) view.current.held = null;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // game loop: rules tick + render
  useEffect(() => {
    const ctx = canvas.current!.getContext('2d')!;
    let raf = 0;
    const loop = () => {
      const r = run.current, v = view.current;
      const now = performance.now();
      if (v.held) doAct(...v.held);
      const ev = tick(r, now);
      if (ev.failed) v.held = null;
      if (ev.deposited) buzz([20, 60, 20]);
      if (ev.failed) buzz(200);
      if (ev.deposited || ev.failed || Math.abs(r.energy - shownEnergy.current) >= 0.5 || depthOf(r) !== shownDepth.current) sync();
      const targetCam = Math.max(0, Math.min(H - VIEW_ROWS, r.py - 5)) * T;
      v.camY += (targetCam - v.camY) * 0.15;
      if (v.swing > 0) v.swing--;

      ctx.save();
      ctx.clearRect(0, 0, W * T, VIEW_ROWS * T);
      const sky = ctx.createLinearGradient(0, 0, 0, SURFACE * T);
      sky.addColorStop(0, '#9fd3f0'); sky.addColorStop(1, '#d8efe0');
      ctx.translate(0, -Math.round(v.camY));
      ctx.fillStyle = sky; ctx.fillRect(0, 0, W * T, SURFACE * T);

      const y0 = Math.floor(v.camY / T), y1 = Math.min(H, y0 + VIEW_ROWS + 1);
      for (let y = y0; y < y1; y++) for (let x = 0; x < W; x++) {
        const t = r.grid[y][x];
        if (y < SURFACE && t === Tile.Air) continue;
        let [base, spot] = COLORS[t];
        if (t === Tile.Stone || t === Tile.Ore || t === Tile.Hard) base = LAYERS[Math.min(LAYERS.length - 1, Math.floor((y - SURFACE) / 15))] ?? base;
        ctx.fillStyle = base; ctx.fillRect(x * T, y * T, T, T);
        if (t === Tile.Air) continue;
        for (let i = 0; i < (t === Tile.Ore || t === Tile.Gem ? 5 : 4); i++) {
          ctx.fillStyle = spot;
          const sx = rand(x, y, i) * (T - 6), sy = rand(y, x, i + 5) * (T - 6);
          const sz = t === Tile.Ore || t === Tile.Gem ? 6 : 4;
          if (t === Tile.Gem) { ctx.beginPath(); ctx.moveTo(x * T + sx + 3, y * T + sy); ctx.lineTo(x * T + sx + 6, y * T + sy + 3); ctx.lineTo(x * T + sx + 3, y * T + sy + 6); ctx.lineTo(x * T + sx, y * T + sy + 3); ctx.fill(); }
          else ctx.fillRect(x * T + sx, y * T + sy, sz, sz);
          if (t === Tile.Ore) { ctx.fillStyle = '#ffd9a0'; ctx.fillRect(x * T + sx, y * T + sy, 2, 2); }
        }
        if (t === Tile.Chest) {
          ctx.fillStyle = '#7a5230'; ctx.fillRect(x * T + 5, y * T + 10, T - 10, T - 14);
          ctx.fillStyle = '#c8902f'; ctx.fillRect(x * T + 5, y * T + 10, T - 10, 4); ctx.fillRect(x * T + T / 2 - 2, y * T + 14, 4, 5);
        }
        if (y === SURFACE && (t === Tile.Dirt || t === Tile.Stone)) { ctx.fillStyle = '#6fae4f'; ctx.fillRect(x * T, y * T, T, 6); }
        // bevel: lit top-left edge, shaded bottom-right edge, so blocks read as chunky stones
        ctx.fillStyle = '#ffffff22'; ctx.fillRect(x * T, y * T, T, 3); ctx.fillRect(x * T, y * T, 3, T);
        ctx.fillStyle = '#00000038'; ctx.fillRect(x * T, y * T + T - 3, T, 3); ctx.fillRect(x * T + T - 3, y * T, 3, T);
        const dmg = r.dmg.get(`${x},${y}`);
        if (dmg) {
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
      for (const l of r.ladders) {
        const [x, y] = l.split(',').map(Number);
        ctx.beginPath(); ctx.moveTo(x * T + 8, y * T); ctx.lineTo(x * T + 8, y * T + T); ctx.moveTo(x * T + T - 8, y * T); ctx.lineTo(x * T + T - 8, y * T + T);
        for (let i = 6; i < T; i += 9) { ctx.moveTo(x * T + 8, y * T + i); ctx.lineTo(x * T + T - 8, y * T + i); }
        ctx.stroke();
      }
      ctx.lineWidth = 1;
      // deposit cart with a signpost
      {
        const sx = STATION_X * T, sy = (SURFACE - 1) * T;
        ctx.fillStyle = '#6b4a2f'; ctx.fillRect(sx + 2, sy + 12, T - 4, 14);
        ctx.fillStyle = '#8a6240'; ctx.fillRect(sx + 4, sy + 14, T - 8, 4);
        ctx.fillStyle = '#e08a3a'; ctx.fillRect(sx + 7, sy + 8, 6, 5); ctx.fillStyle = '#9a9690'; ctx.fillRect(sx + 15, sy + 7, 8, 6);
        ctx.fillStyle = '#333'; ctx.beginPath(); ctx.arc(sx + 9, sy + 28, 3, 0, 7); ctx.arc(sx + T - 9, sy + 28, 3, 0, 7); ctx.fill();
        ctx.fillStyle = '#7a5230'; ctx.fillRect(sx - 8, sy - 14, 3, 44);
        ctx.fillStyle = '#fffaf2'; ctx.fillRect(sx - 22, sy - 20, 34, 12);
        ctx.fillStyle = '#3b2f24'; ctx.font = 'bold 8px sans-serif'; ctx.fillText('DEPOSIT', sx - 21, sy - 11);
      }
      // miner
      const mx = r.px * T, my = r.py * T;
      ctx.fillStyle = '#3d5a80'; ctx.fillRect(mx + 9, my + 14, 14, 12);
      ctx.fillStyle = '#2b2b2b'; ctx.fillRect(mx + 10, my + 26, 5, 6); ctx.fillRect(mx + 17, my + 26, 5, 6);
      ctx.fillStyle = '#f1c59b'; ctx.fillRect(mx + 10, my + 5, 12, 10);
      ctx.fillStyle = '#e0b030'; ctx.fillRect(mx + 8, my + 2, 16, 5);
      ctx.fillStyle = '#fff7b0'; ctx.fillRect(mx + (r.facing > 0 ? 21 : 7), my + 3, 4, 3);
      ctx.fillStyle = '#222'; ctx.fillRect(mx + (r.facing > 0 ? 18 : 12), my + 9, 2, 2);
      ctx.save();
      ctx.translate(mx + (r.facing > 0 ? 24 : 8), my + 18);
      ctx.rotate((r.facing > 0 ? 1 : -1) * (v.swing > 0 ? 0.9 : -0.3));
      ctx.fillStyle = '#7a5230'; ctx.fillRect(-1, -12, 3, 14);
      ctx.fillStyle = '#c0c4c8'; ctx.fillRect(-6, -14, 14, 3);
      ctx.restore();
      // particles
      v.particles = v.particles.filter((p) => p.life-- > 0);
      for (const p of v.particles) { p.x += p.vx; p.y += p.vy; p.vy += 0.3; ctx.fillStyle = p.c; ctx.fillRect(p.x, p.y, 3, 3); }
      // darkness with lamp light
      const dark = Math.min(0.88, Math.max(0, (r.py - SURFACE - 1) * 0.08 + r.p.tier * 0.3));
      if (dark > 0) {
        const g = ctx.createRadialGradient(mx + T / 2, my + T / 2, 40, mx + T / 2, my + T / 2, 170);
        g.addColorStop(0, 'rgba(10,6,4,0)'); g.addColorStop(1, `rgba(10,6,4,${dark})`);
        ctx.fillStyle = g; ctx.fillRect(0, v.camY, W * T, VIEW_ROWS * T);
      }
      ctx.restore();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = canvas.current!.getBoundingClientRect();
    const r = run.current;
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * W);
    const y = Math.floor((((e.clientY - rect.top) / rect.height) * VIEW_ROWS * T + view.current.camY) / T);
    const dx = x - r.px, dy = y - r.py;
    if (Math.abs(dx) + Math.abs(dy) === 1) doAct(dx, dy);
    else if (dy === 0 && dx !== 0) doAct(Math.sign(dx), 0);
    else if (dx === 0 && dy !== 0) doAct(0, Math.sign(dy));
  };

  const hold = (d: Dir | null) => { view.current.held = d; if (d) doAct(...d); };
  // a plain function, not a nested component: a component defined here would be a new type on
  // every render, remounting the buttons mid-press (dropped taps and holds on phones)
  const dbtn = (d: Dir, label: string) => (
    <button key={label} aria-label={DIR_NAMES[label]} onPointerDown={(e) => { e.preventDefault(); hold(d); }} onPointerUp={() => hold(null)} onPointerLeave={() => hold(null)} onPointerCancel={() => hold(null)}>{label}</button>
  );
  const r = run.current;
  const carried = runValue(r, hud.carried), banked = runValue(r, hud.banked);
  const pct = Math.max(0, hud.energy / r.maxEnergy);
  return (
    <div className="game mine">
      <div className="game-hud">
        <span>⬇ {hud.depth}m <small>(drain ×{depthDrain(hud.depth).toFixed(1)})</small>{record > 0 && (hud.depth > record ? <b className="good"> 🏆 new record!</b> : <small> · record {record}m</small>)}</span>
        {params.vein !== undefined && <span className={hud.depth >= params.vein && hud.depth < params.vein + VEIN_SIZE ? 'good' : ''}>🟠 rich vein {params.vein}–{params.vein + VEIN_SIZE}m</span>}
        <span>🎒 {fmtDelta(carried) || 'empty'}</span>
        <span>🏦 {fmtDelta(banked) || 'nothing banked'}{fmtItems(r.bankedItems) && ` ${fmtItems(r.bankedItems)}`}</span>
        {fmtItems(r.carriedItems) && <span>🎒 {fmtItems(r.carriedItems)}</span>}
        {(r.p.snacks ?? 0) > 0 && <button className="small" disabled={r.snacksEaten >= (r.p.snacks ?? 0)} onClick={eat}>🥪 Eat ({(r.p.snacks ?? 0) - r.snacksEaten})</button>}
      </div>
      <div className="energy"><div className={pct < 0.25 ? 'low' : ''} style={{ width: `${pct * 100}%` }} /><span>🫁 {Math.ceil(hud.energy)}/{r.maxEnergy}</span></div>
      <div className="mine-play">
        <canvas ref={canvas} width={W * T} height={VIEW_ROWS * T} onClick={onClick} className="mine-canvas" />
        <div className="dpad">
          {dbtn([0, -1], '▲')}
          <div>{dbtn([-1, 0], '◀')}{dbtn([0, 1], '▼')}{dbtn([1, 0], '▶')}</div>
        </div>
      </div>
      {msg && <p className="good">{msg}</p>}
      {hud.failed && <p className="err">😵 You passed out! Lost {fmtDelta(runValue(r, hud.lost)) || 'nothing'} — only deposited loot is safe.</p>}
      <button className="big" onClick={finish}>Leave mine {fmtDelta(banked, '+')}</button>
      {!hud.failed && Object.keys(carried).length > 0 && <p className="hint">⚠️ Leaving now loses your backpack — deposit at the cart on the surface first.</p>}
      <p className="hint">Energy drains over time and with every step and swing — faster the deeper you go. Climb back to the cart to bank your loot. 💪 {r.swingMs}ms · 🥾 {r.moveMs}ms</p>
    </div>
  );
}
