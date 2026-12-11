import { useEffect, useRef, useState } from 'react';
import { NoInputs, Pop, Summary, grade, type CraftProps, type Feedback } from './common.tsx';
import { GRINDING } from '../../../../shared/game.ts';

/** Tap when the marker on the turning millstone passes the top notch. Dead-centre taps grind double. */
export function Grinding({ tier, max, onDone }: CraftProps) {
  const [angle, setAngle] = useState(0);
  const [left, setLeft] = useState(GRINDING.seconds);
  const [fb, setFb] = useState<Feedback | null>(null);
  const [over, setOver] = useState(false);
  const st = useRef({ a: 0, t: 0, flour: 0, combo: 0, best: 0, perfects: 0 });
  const win = GRINDING.window(tier);
  const speed = GRINDING.speed(tier);

  useEffect(() => {
    if (max === 0 || over) return;
    let raf = 0, last = performance.now();
    const loop = (ts: number) => {
      const dt = Math.min(0.05, (ts - last) / 1000); last = ts;
      const s = st.current;
      s.t += dt; s.a = (s.a + speed * dt) % 360;
      setAngle(s.a); setLeft(Math.max(0, Math.ceil(GRINDING.seconds - s.t)));
      if (s.t >= GRINDING.seconds || s.flour >= max) return setOver(true);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [max, over, speed]);

  const s = st.current;
  if (max === 0) return <NoInputs onDone={onDone} />;
  if (over) return <Summary made={s.flour} max={max} unit="flour" perfects={s.perfects} best={s.best} onDone={onDone} />;

  const tap = () => {
    const kind = grade(Math.min(s.a, 360 - s.a), win, win * GRINDING.perfect);
    const add = { perfect: 2, good: 1, miss: 0 }[kind];
    s.flour = Math.min(max, s.flour + add);
    s.combo = add ? s.combo + 1 : 0;
    s.best = Math.max(s.best, s.combo);
    if (kind === 'perfect') s.perfects++;
    setFb({ kind, n: (fb?.n ?? 0) + 1, text: { perfect: 'Perfect! +2', good: 'Nice +1', miss: 'Miss' }[kind] });
  };

  return (
    <div className="game">
      <div className="game-hud">⏱ {left}s · 🥣 {s.flour}/{max} flour {s.combo >= 2 && <span className="combo">🔥×{s.combo}</span>}</div>
      <div className="mill" onPointerDown={tap}>
        <div className="notch" style={{ transform: `rotate(${-win}deg)` }} />
        <div className="notch" style={{ transform: `rotate(${win}deg)` }} />
        <div className="stone" style={{ transform: `rotate(${angle}deg)` }}><div className="marker" /></div>
      </div>
      <Pop fb={fb} idle="Tap as the marker passes the notches. Dead centre grinds double." />
    </div>
  );
}
