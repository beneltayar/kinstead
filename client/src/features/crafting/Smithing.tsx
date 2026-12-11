import { useEffect, useRef, useState } from 'react';
import { NoInputs, Pop, Summary, grade, type CraftProps, type Feedback } from './common.tsx';
import { SMITHING } from '../../../../shared/game.ts';

/** Strike when the needle is in the glowing zone. A centre strike forges two pieces. */
export function Smithing({ tier, max, onDone }: CraftProps) {
  const zone = SMITHING.zone(tier);
  const speed = SMITHING.speed(tier);
  const [pos, setPos] = useState(0);
  const [zoneStart, setZoneStart] = useState(40);
  const [fb, setFb] = useState<Feedback | null>(null);
  const st = useRef({ pos: 0, dir: 1, strikes: 0, made: 0, combo: 0, best: 0, perfects: 0 });
  const s = st.current;
  const over = s.strikes >= SMITHING.strikes || s.made >= max;

  useEffect(() => {
    if (over) return;
    let raf = 0;
    const tick = () => {
      s.pos += speed * s.dir;
      if (s.pos >= 100 || s.pos <= 0) s.dir *= -1;
      setPos(s.pos);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [speed, over, s]);

  if (max === 0) return <NoInputs onDone={onDone} />;
  if (over) return <Summary made={s.made} max={max} unit="forged" perfects={s.perfects} best={s.best} onDone={onDone} />;

  const strike = () => {
    const kind = grade(Math.abs(s.pos - (zoneStart + zone / 2)), zone / 2, (zone / 2) * SMITHING.perfect);
    const add = { perfect: 2, good: 1, miss: 0 }[kind];
    s.made = Math.min(max, s.made + add);
    s.combo = add ? s.combo + 1 : 0;
    s.best = Math.max(s.best, s.combo);
    if (kind === 'perfect') s.perfects++;
    s.strikes++;
    setFb({ kind, n: s.strikes, text: { perfect: 'CLANG! Perfect +2', good: 'Clang +1', miss: 'Thunk… miss' }[kind] });
    setZoneStart(10 + Math.random() * (80 - zone));
  };

  return (
    <div className="game">
      <div className="game-hud">🔨 {s.strikes}/{SMITHING.strikes} strikes · ⚙️ {s.made}/{max} forged {s.combo >= 2 && <span className="combo">🔥×{s.combo}</span>}</div>
      <div className="bar">
        <div className="zone" style={{ left: `${zoneStart}%`, width: `${zone}%` }} />
        <div className="zone-core" style={{ left: `${zoneStart + zone / 2}%`, width: `${zone * SMITHING.perfect}%` }} />
        <div className="needle" style={{ left: `${pos}%` }} />
      </div>
      <button className="big" onPointerDown={strike}>STRIKE!</button>
      <Pop fb={fb} idle="Strike in the zone. Hit the bright centre to forge double." />
    </div>
  );
}
