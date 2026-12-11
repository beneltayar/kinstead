import { useEffect, useRef, useState } from 'react';
import { NoInputs, type CraftProps } from './common.tsx';
import { GRINDING } from '../../../shared/game.ts';

const SECONDS = GRINDING.seconds;

/** Tap when the marker on the turning millstone passes the top notch. */
export function Grinding({ tier, max, onDone }: CraftProps) {
  const [angle, setAngle] = useState(0);
  const [flour, setFlour] = useState(0);
  const [combo, setCombo] = useState(0);
  const [left, setLeft] = useState(SECONDS);
  const [flash, setFlash] = useState('');
  const st = useRef({ a: 0, t: 0, flour: 0, done: false });
  const window_ = GRINDING.window(tier);
  const speed = GRINDING.speed(tier);

  useEffect(() => {
    if (max === 0) return;
    let raf = 0, last = performance.now();
    const loop = (ts: number) => {
      const dt = Math.min(0.05, (ts - last) / 1000); last = ts;
      const s = st.current;
      s.t += dt; s.a = (s.a + speed * dt) % 360;
      setAngle(s.a); setLeft(Math.max(0, Math.ceil(SECONDS - s.t)));
      if (!s.done && (s.t >= SECONDS || s.flour >= max)) { s.done = true; onDone(s.flour); return; }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (max === 0) return <NoInputs onDone={onDone} />;

  const tap = () => {
    const a = st.current.a;
    const d = Math.min(a, 360 - a);
    if (d <= window_) {
      const add = combo >= 4 ? 2 : 1; // streak bonus
      st.current.flour = Math.min(max, st.current.flour + add);
      setFlour(st.current.flour); setCombo((c) => c + 1); setFlash(add > 1 ? 'Perfect streak! +2' : 'Nice!');
    } else { setCombo(0); setFlash('Miss'); }
  };

  return (
    <div className="game">
      <div className="game-hud">⏱ {left}s · 🥣 {flour}/{max} flour {combo >= 3 && `· 🔥×${combo}`}</div>
      <div className="mill" onPointerDown={tap}>
        <div className="notch" style={{ transform: `rotate(${-window_}deg)` }} />
        <div className="notch" style={{ transform: `rotate(${window_}deg)` }} />
        <div className="stone" style={{ transform: `rotate(${angle}deg)` }}><div className="marker" /></div>
      </div>
      <p className="hint">{flash || 'Tap when the marker passes between the notches.'}</p>
    </div>
  );
}
