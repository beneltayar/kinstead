export interface CraftProps { tier: number; max: number; onDone: (successes: number) => void }

export function NoInputs({ onDone }: { onDone: (n: number) => void }) {
  return (
    <div className="game">
      <p>You don't have the ingredients for this recipe yet.</p>
      <button onClick={() => onDone(0)}>Back</button>
    </div>
  );
}
