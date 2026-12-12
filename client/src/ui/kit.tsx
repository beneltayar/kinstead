// Shared UI building blocks. Use these instead of ad-hoc cards, bars and cost buttons.
import { useState, type ReactNode } from 'react';
import { canAfford, fmtDelta, missing, type Delta, type Resources } from '../../../shared/game.ts';

/** A card. `sub` is the explanation: hidden behind a small "?" so panels read like a game, not a form. */
export function Card({ title, sub, right, children, className = '' }: { title?: ReactNode; sub?: ReactNode; right?: ReactNode; children?: ReactNode; className?: string }) {
  const [help, setHelp] = useState(false);
  return (
    <div className={`card ${className}`}>
      {title && (
        <div className="card-title">
          <h3>{title}{sub && <button className="help" aria-label="What is this?" onClick={() => setHelp(!help)}>?</button>}</h3>
          {right}
        </div>
      )}
      {help && <small className="card-help">{sub}</small>}
      {children}
    </div>
  );
}

export function ProgressBar({ pct, thin }: { pct: number; thin?: boolean }) {
  return <div className={`xpbar ${thin ? 'thin' : ''}`}><div style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} /></div>;
}

/** A button that shows its cost and is disabled (greyed) when the town can't afford it. */
export function CostButton({ cost, have, onClick, children, secondary, disabled }: {
  cost: Delta; have: Resources; onClick: () => void; children: ReactNode; secondary?: boolean; disabled?: boolean;
}) {
  const short = !canAfford(have, cost);
  return (
    <button className={secondary ? 'secondary' : ''} disabled={disabled || short} onClick={onClick}>
      {children}{short ? <> · still need {fmtDelta(missing(have, cost))}</> : fmtDelta(cost) && <> · {fmtDelta(cost)}</>}
    </button>
  );
}
