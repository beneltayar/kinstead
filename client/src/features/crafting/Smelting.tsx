import { useEffect, useRef, useState } from 'react';
import { NoInputs, Pop, Summary, type CraftProps, type Feedback } from './common.tsx';
import { SMELTING } from '../../../../shared/game.ts';

/** Hold the bellows to heat the furnace; keep the temperature inside the moving zone.
 *  Holding it in the bright core smelts twice as fast. */
export function Smelting({ tier, max, onDone }: CraftProps) {
  const [, render] = useState(0);
  const [fb, setFb] = useState<Feedback | null>(null);
  const held = useRef(false);
  const st = useRef({ temp: 20, zone: 50, zv: 0.15, progress: 0, bars: 0, t: 0, inZone: false, combo: 0, best: 0, perfects: 0, n: 0 });
  const width = SMELTING.zoneWidth(tier);
  const s = st.current;
  const over = s.t >= SMELTING.seconds || s.bars >= max;

  useEffect(() => {
    if (max === 0 || over) return;
    let raf = 0, last = performance.now();
    const loop = (ts: number) => {
      const dt = Math.min(0.05, (ts - last) / 1000); last = ts;
      s.t += dt;
      s.temp = Math.max(0, Math.min(100, s.temp + (held.current ? 55 : -38 - tier * 8) * dt));
      s.zone += s.zv * (1 + tier * 0.6);
      if (s.zone < 25 || s.zone > 80 || Math.random() < 0.01) s.zv *= -1;
      const d = Math.abs(s.temp - s.zone);
      const inZone = d < width / 2, core = d < (width / 2) * SMELTING.perfect;
      if (s.inZone && !inZone) { s.combo = 0; setFb({ kind: 'miss', text: s.temp > s.zone ? 'Too hot!' : 'Too cold!', n: ++s.n }); }
      s.inZone = inZone;
      if (inZone) s.progress += (core ? 2 : 1) * dt / SMELTING.secsPerBar;
      if (s.progress >= 1) {
        s.progress = 0; s.bars++; s.combo++; s.best = Math.max(s.best, s.combo);
        if (core) s.perfects++;
        setFb({ kind: core ? 'perfect' : 'good', text: core ? 'Perfect pour!' : 'Bar done', n: ++s.n });
      }
      render((x) => x + 1);
      if (s.t < SMELTING.seconds && s.bars < max) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [max, over, tier, width, s]);

  if (max === 0) return <NoInputs onDone={onDone} />;
  if (over) return <Summary made={s.bars} max={max} unit="bars" perfects={s.perfects} best={s.best} onDone={onDone} />;

  return (
    <div className="game">
      <div className="game-hud">⏱ {Math.ceil(SMELTING.seconds - s.t)}s · 🧱 {s.bars}/{max} bars {s.combo >= 2 && <span className="combo">🔥×{s.combo}</span>}</div>
      <div className="thermo">
        <div className="tzone" style={{ bottom: `${s.zone - width / 2}%`, height: `${width}%` }} />
        <div className="tzone core" style={{ bottom: `${s.zone - (width / 2) * SMELTING.perfect}%`, height: `${width * SMELTING.perfect}%` }} />
        <div className={`tfill ${s.inZone ? 'hot' : ''}`} style={{ height: `${s.temp}%` }} />
      </div>
      <div className="xpbar" style={{ width: 200 }}><div style={{ width: `${s.progress * 100}%` }} /></div>
      <button className="big"
        onPointerDown={() => (held.current = true)} onPointerUp={() => (held.current = false)}
        onPointerLeave={() => (held.current = false)} onPointerCancel={() => (held.current = false)} onContextMenu={(e) => e.preventDefault()}>
        🔥 Hold to pump
      </button>
      <Pop fb={fb} idle="Keep the heat in the band. The bright core smelts twice as fast." />
    </div>
  );
}
