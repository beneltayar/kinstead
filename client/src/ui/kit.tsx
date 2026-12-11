// Shared UI building blocks. Use these instead of ad-hoc cards, bars and cost buttons.
import type { ReactNode } from 'react';
import { canAfford, fmtDelta, type Delta, type Resources } from '../../../shared/game.ts';

export function Card({ title, sub, right, children, className = '' }: { title?: ReactNode; sub?: ReactNode; right?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={`card ${className}`}>
      {title && (
        <div className="card-title">
          <h3>{title} {sub && <small>{sub}</small>}</h3>
          {right}
        </div>
      )}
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
  return (
    <button className={secondary ? 'secondary' : ''} disabled={disabled || !canAfford(have, cost)} onClick={onClick}>
      {children}{fmtDelta(cost) && <> · {fmtDelta(cost)}</>}
    </button>
  );
}
