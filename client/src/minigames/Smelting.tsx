import { useEffect, useRef, useState } from 'react';
import { NoInputs, type CraftProps } from './common.tsx';
import { SMELTING } from '../../../shared/game.ts';

const SECONDS = SMELTING.seconds;

/** Hold the bellows to heat the furnace; keep the temperature inside the moving zone. */
export function Smelting({ tier, max, onDone }: CraftProps) {
  const [temp, setTemp] = useState(20);
  const [zone, setZone] = useState(50);
  const [progress, setProgress] = useState(0); // 0..1 toward next bar
  const [bars, setBars] = useState(0);
  const [left, setLeft] = useState(SECONDS);
  const held = useRef(false);
  const st = useRef({ temp: 20, zone: 50, zv: 0.15, progress: 0, bars: 0, t: 0, done: false });
  const width = SMELTING.zoneWidth(tier);

  useEffect(() => {
    if (max === 0) return;
    let raf = 0, last = performance.now();
    const loop = (ts: number) => {
      const dt = Math.min(0.05, (ts - last) / 1000); last = ts;
      const s = st.current;
      s.t += dt;
      s.temp += (held.current ? 55 : -38 - tier * 8) * dt;
      s.temp = Math.max(0, Math.min(100, s.temp));
      s.zone += s.zv * (1 + tier * 0.6);
      if (s.zone < 25 || s.zone > 80 || Math.random() < 0.01) s.zv *= -1;
      if (Math.abs(s.temp - s.zone) < width / 2) {
        s.progress += dt / SMELTING.secsPerBar;
        if (s.progress >= 1) { s.progress = 0; s.bars++; setBars(s.bars); }
      }
      setTemp(s.temp); setZone(s.zone); setProgress(s.progress);
      setLeft(Math.max(0, Math.ceil(SECONDS - s.t)));
      if (!s.done && (s.t >= SECONDS || s.bars >= max)) { s.done = true; onDone(s.bars); return; }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (max === 0) return <NoInputs onDone={onDone} />;
  const inZone = Math.abs(temp - zone) < width / 2;

  return (
    <div className="game">
      <div className="game-hud">⏱ {left}s · 🧱 {bars}/{max} bars</div>
      <div className="thermo">
        <div className="tzone" style={{ bottom: `${zone - width / 2}%`, height: `${width}%` }} />
        <div className={`tfill ${inZone ? 'hot' : ''}`} style={{ height: `${temp}%` }} />
      </div>
      <div className="xpbar" style={{ width: 200 }}><div style={{ width: `${progress * 100}%` }} /></div>
      <button className="big"
        onPointerDown={() => (held.current = true)} onPointerUp={() => (held.current = false)} onPointerLeave={() => (held.current = false)}>
        🔥 Hold to pump
      </button>
      <p className="hint">Keep the heat inside the glowing band to smelt.</p>
    </div>
  );
}
