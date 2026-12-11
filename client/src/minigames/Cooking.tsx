import { useEffect, useRef, useState } from 'react';
import { NoInputs, type CraftProps } from './common.tsx';
import { COOKING } from '../../../shared/game.ts';

const SECONDS = COOKING.seconds;
const INGREDIENTS = ['🥣', '🌾', '🧂', '🧈', '🥚', '🧅'];

/** Memorize the order, then add the ingredients in that order. */
export function Cooking({ tier, max, onDone }: CraftProps) {
  const len = COOKING.length(tier);
  const pool = INGREDIENTS.slice(0, 4 + Math.min(2, tier));
  const newOrder = () => Array.from({ length: len }, () => pool[Math.floor(Math.random() * pool.length)]);
  const [order, setOrder] = useState(newOrder);
  const [shown, setShown] = useState(true);
  const [step, setStep] = useState(0);
  const [meals, setMeals] = useState(0);
  const [left, setLeft] = useState(SECONDS);
  const [msg, setMsg] = useState('');
  const done = useRef(false);
  const mealsRef = useRef(0);

  useEffect(() => {
    if (max === 0) return;
    const id = setInterval(() => setLeft((l) => l - 1), 1000);
    return () => clearInterval(id);
  }, [max]);
  useEffect(() => {
    if (!done.current && max > 0 && (left <= 0 || mealsRef.current >= max)) { done.current = true; onDone(mealsRef.current); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left, meals]);
  useEffect(() => {
    if (!shown) return;
    const id = setTimeout(() => setShown(false), 1200 + len * 350);
    return () => clearTimeout(id);
  }, [shown, len]);

  if (max === 0) return <NoInputs onDone={onDone} />;

  const add = (ing: string) => {
    if (shown) return;
    if (ing !== order[step]) { setMsg('Oops — burnt! New recipe.'); setOrder(newOrder()); setStep(0); setShown(true); return; }
    if (step + 1 === len) {
      mealsRef.current++; setMeals(mealsRef.current); setMsg('Delicious! 🍲');
      setOrder(newOrder()); setStep(0); setShown(true);
    } else setStep(step + 1);
  };

  return (
    <div className="game">
      <div className="game-hud">⏱ {Math.max(0, left)}s · 🍲 {meals}/{max} meals</div>
      <div className="recipe">
        {order.map((o, i) => <span key={i} className={i < step ? 'done' : ''}>{shown || i < step ? o : '❔'}</span>)}
      </div>
      <div className="pantry">
        {pool.map((ing) => <button key={ing} className="tile" disabled={shown} onClick={() => add(ing)}>{ing}</button>)}
      </div>
      <p className="hint">{msg || (shown ? 'Memorize the recipe…' : 'Add the ingredients in order.')}</p>
    </div>
  );
}
