import { useRef, useState } from 'react';
import { useCountdown } from './useCountdown.ts';

/** Click rocks to break them. Higher tiers = tougher rocks. */
export function Mining({ tier, onDone }: { tier: number; onDone: (score: number) => void }) {
  const maxHp = 3 + tier * 2;
  const [rocks, setRocks] = useState(() => Array(9).fill(maxHp) as number[]);
  const [score, setScore] = useState(0);
  const scoreRef = useRef(0);
  const left = useCountdown(20, () => onDone(scoreRef.current));

  const hit = (i: number) => {
    setRocks((rs) => {
      const next = [...rs];
      next[i]--;
      if (next[i] <= 0) {
        next[i] = maxHp;
        scoreRef.current++;
        setScore(scoreRef.current);
      }
      return next;
    });
  };

  return (
    <div className="game">
      <div className="game-hud">⏱ {left}s · ⛏️ {score} ore</div>
      <div className="grid3">
        {rocks.map((hp, i) => (
          <button key={i} className="tile rock" onClick={() => hit(i)} style={{ opacity: 0.35 + 0.65 * (hp / maxHp) }}>
            🪨
          </button>
        ))}
      </div>
    </div>
  );
}
