import { useEffect, useRef, useState } from 'react';
import { NoInputs, Pop, Summary, type CraftProps, type Feedback } from './common.tsx';
import { COOKING } from '../../../../shared/game.ts';

const INGREDIENTS = ['🥣', '🌾', '🧂', '🧈', '🥚', '🧅'];

/** Memorize the order, then add the ingredients in that order. Quick, clean meals count double. */
export function Cooking({ tier, max, onDone }: CraftProps) {
  const len = COOKING.length(tier);
  const pool = INGREDIENTS.slice(0, 4 + Math.min(2, tier));
  const newOrder = () => Array.from({ length: len }, () => pool[Math.floor(Math.random() * pool.length)]);
  const [order, setOrder] = useState(newOrder);
  const [shown, setShown] = useState(true);
  const [step, setStep] = useState(0);
  const [left, setLeft] = useState(COOKING.seconds);
  const [fb, setFb] = useState<Feedback | null>(null);
  const st = useRef({ meals: 0, combo: 0, best: 0, perfects: 0, hiddenAt: 0, n: 0 });
  const s = st.current;
  const over = left <= 0 || s.meals >= max;

  useEffect(() => {
    if (max === 0 || over) return;
    const id = setInterval(() => setLeft((l) => l - 1), 1000);
    return () => clearInterval(id);
  }, [max, over]);
  useEffect(() => {
    if (!shown) return;
    const id = setTimeout(() => { setShown(false); s.hiddenAt = performance.now(); }, 1200 + len * 350);
    return () => clearTimeout(id);
  }, [shown, len, s]);

  if (max === 0) return <NoInputs onDone={onDone} />;
  if (over) return <Summary made={s.meals} max={max} unit="meals" perfects={s.perfects} best={s.best} onDone={onDone} />;

  const next = (f: Omit<Feedback, 'n'>) => { setFb({ ...f, n: ++s.n }); setOrder(newOrder()); setStep(0); setShown(true); };
  const add = (ing: string) => {
    if (shown) return;
    if (ing !== order[step]) { s.combo = 0; return next({ kind: 'miss', text: 'Oops — burnt! New recipe.' }); }
    if (step + 1 < len) return setStep(step + 1);
    const quick = (performance.now() - s.hiddenAt) / 1000 <= len * COOKING.perfectSecsPerItem;
    s.meals = Math.min(max, s.meals + (quick ? 2 : 1));
    s.best = Math.max(s.best, ++s.combo);
    if (quick) s.perfects++;
    next(quick ? { kind: 'perfect', text: 'Chef’s kiss! +2 🍲' } : { kind: 'good', text: 'Delicious! +1 🍲' });
  };

  return (
    <div className="game">
      <div className="game-hud">⏱ {left}s · 🍲 {s.meals}/{max} meals {s.combo >= 2 && <span className="combo">🔥×{s.combo}</span>}</div>
      <div className="recipe">
        {order.map((o, i) => <span key={i} className={i < step ? 'done' : ''}>{shown || i < step ? o : '❔'}</span>)}
      </div>
      <div className="pantry">
        {pool.map((ing) => <button key={ing} className="tile" disabled={shown} onClick={() => add(ing)}>{ing}</button>)}
      </div>
      <Pop fb={fb} idle={shown ? 'Memorize the recipe…' : 'Add the ingredients in order — fast for double.'} />
    </div>
  );
}
