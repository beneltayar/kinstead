import { useEffect, useRef, useState } from 'react';

const STRIKES = 12;

/** Strike when the needle is in the glowing zone. Each good strike: 2 ore → iron. */
export function Smithing({ tier, ore, onDone }: { tier: number; ore: number; onDone: (score: number) => void }) {
  const zone = 22 - tier * 4; // zone width in %
  const speed = 0.9 + tier * 0.35; // % per frame
  const maxStrikes = Math.min(STRIKES, Math.floor(ore / 2));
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
    if (maxStrikes > 0 && strikes >= maxStrikes) onDone(score);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [strikes]);

  if (maxStrikes === 0) {
    return (
      <div className="game">
        <p>Not enough ore — you need at least 2. Go mining first! ⛏️</p>
        <button onClick={() => onDone(0)}>Back</button>
      </div>
    );
  }

  const strike = () => {
    const p = posRef.current;
    if (p >= zoneStart && p <= zoneStart + zone) setScore((s) => s + 1);
    setStrikes((s) => s + 1);
    setZoneStart(10 + Math.random() * (80 - zone));
  };

  return (
    <div className="game">
      <div className="game-hud">🔨 {strikes}/{maxStrikes} strikes · ⚙️ {score} good</div>
      <div className="bar">
        <div className="zone" style={{ left: `${zoneStart}%`, width: `${zone}%` }} />
        <div className="needle" style={{ left: `${pos}%` }} />
      </div>
      <button className="big" onClick={strike}>STRIKE!</button>
    </div>
  );
}
