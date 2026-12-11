export interface CraftProps { tier: number; max: number; onDone: (successes: number) => void }

export type Hit = 'perfect' | 'good' | 'miss';
export interface Feedback { kind: Hit; text: string; n: number }

/** Grades a distance from the target: inside `perfect` → perfect, inside `good` → good. */
export const grade = (dist: number, good: number, perfect: number): Hit =>
  dist <= perfect ? 'perfect' : dist <= good ? 'good' : 'miss';

/** Pops a short "Perfect!/Nice/Miss" label; re-keyed so the animation replays each hit. */
export function Pop({ fb, idle }: { fb: Feedback | null; idle: string }) {
  return fb ? <p key={fb.n} className={`hint pop ${fb.kind}`}>{fb.text}</p> : <p className="hint">{idle}</p>;
}

/** End-of-run summary; the player collects to finish. */
export function Summary({ made, max, unit, perfects, best, onDone }:
  { made: number; max: number; unit: string; perfects: number; best: number; onDone: (n: number) => void }) {
  return (
    <div className="game craft-summary">
      <h3>{made >= max ? 'Batch complete!' : 'Time!'}</h3>
      <div className="big-num">{made} <small>/ {max} {unit}</small></div>
      <p>✨ {perfects} perfect · 🔥 best streak {best}</p>
      <button className="big" onClick={() => onDone(made)}>Collect</button>
    </div>
  );
}

export function NoInputs({ onDone }: { onDone: (n: number) => void }) {
  return (
    <div className="game">
      <p>You don't have the ingredients for this recipe yet.</p>
      <button onClick={() => onDone(0)}>Back</button>
    </div>
  );
}
