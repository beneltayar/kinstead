import { useEffect, useRef, useState } from 'react';
import { NoInputs, type CraftProps } from './common.tsx';
import { SMITHING } from '../../../shared/game.ts';

/** Strike when the needle is in the glowing zone. Each good strike forges one piece. */
export function Smithing({ tier, max, onDone }: CraftProps) {
  const strikesMax = Math.min(SMITHING.strikes, max);
  const zone = SMITHING.zone(tier);
  const speed = SMITHING.speed(tier);
  const [pos, setPos] = useState(0);
  const [zoneStart, setZoneStart] = useState(40);
  const [strikes, setStrikes] = useState(0);
  const [score, setScore] = useState(0);
  const dir = useRef(1);
  const posRef = useRef(0);

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      posRef.current += speed * dir.current;
      if (posRef.current >= 100 || posRef.current <= 0) dir.current *= -1;
      setPos(posRef.current);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [speed]);

  useEffect(() => {
    if (strikesMax > 0 && strikes >= strikesMax) onDone(score);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [strikes]);

  if (strikesMax === 0) return <NoInputs onDone={onDone} />;

  const strike = () => {
    const p = posRef.current;
    if (p >= zoneStart && p <= zoneStart + zone) setScore((s) => s + 1);
    setStrikes((s) => s + 1);
    setZoneStart(10 + Math.random() * (80 - zone));
  };

  return (
    <div className="game">
      <div className="game-hud">🔨 {strikes}/{strikesMax} strikes · ⚙️ {score} forged</div>
      <div className="bar">
        <div className="zone" style={{ left: `${zoneStart}%`, width: `${zone}%` }} />
        <div className="needle" style={{ left: `${pos}%` }} />
      </div>
      <button className="big" onClick={strike}>STRIKE!</button>
    </div>
  );
}
