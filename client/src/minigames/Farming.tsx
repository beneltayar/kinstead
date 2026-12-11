import { useEffect, useRef, useState } from 'react';
import { useCountdown } from './useCountdown.ts';

type Stage = 'soil' | 'sprout' | 'ripe' | 'withered';
const ICON: Record<Stage, string> = { soil: '🟫', sprout: '🌱', ripe: '🌽', withered: '🥀' };

/** Harvest crops while they're ripe. Higher tiers = shorter ripe window. */
export function Farming({ tier, onDone }: { tier: number; onDone: (score: number) => void }) {
  const ripeMs = 1600 - tier * 300;
  const [plots, setPlots] = useState<Stage[]>(() => Array(9).fill('soil'));
  const [score, setScore] = useState(0);
  const scoreRef = useRef(0);
  const timers = useRef<number[]>([]);
  const left = useCountdown(20, () => onDone(scoreRef.current));

  const set = (i: number, s: Stage) => setPlots((p) => p.map((v, j) => (j === i ? s : v)));
  const grow = (i: number) => {
    const t = (ms: number, f: () => void) => timers.current.push(window.setTimeout(f, ms));
    t(300 + Math.random() * 2500, () => {
      set(i, 'sprout');
      t(600 + Math.random() * 1000, () => {
        set(i, 'ripe');
        t(ripeMs, () => setPlots((p) => (p[i] === 'ripe' ? p.map((v, j) => (j === i ? 'withered' : v)) : p)));
      });
    });
  };

  useEffect(() => {
    for (let i = 0; i < 9; i++) grow(i);
    return () => timers.current.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const click = (i: number) => {
    const s = plots[i];
    if (s === 'ripe') { scoreRef.current++; setScore(scoreRef.current); }
    if (s === 'ripe' || s === 'withered') { set(i, 'soil'); grow(i); }
  };

  return (
    <div className="game">
      <div className="game-hud">⏱ {left}s · 🌽 {score} crops</div>
      <div className="grid3">
        {plots.map((s, i) => (
          <button key={i} className={`tile ${s}`} onClick={() => click(i)}>{ICON[s]}</button>
        ))}
      </div>
      <p className="hint">Click ripe 🌽 to harvest, click 🥀 to replant.</p>
    </div>
  );
}
