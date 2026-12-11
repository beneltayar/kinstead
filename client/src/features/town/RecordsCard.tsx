// Hall of fame: everyone's best single run per skill — friendly rivalry, no new state.
import { SKILLS, SKILL_ICON, bestRun } from '../../../../shared/game.ts';
import type { Ctx } from '../../App.tsx';
import { Card } from '../../ui/kit.tsx';

export function RecordsCard({ ctx }: { ctx: Ctx }) {
  const { town, me } = ctx;
  const rows = SKILLS.map((s) => {
    const top = town.players.map((p) => ({ p, v: bestRun(p, s) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
    return { s, top };
  }).filter((r) => r.top.length);
  if (!rows.length) return null;
  return (
    <Card title="🏆 Hall of fame" sub="best single run in each skill — beat a friend's record">
      {rows.map(({ s, top }) => (
        <div key={s} className="row">
          <span>{SKILL_ICON[s]} {s[0].toUpperCase() + s.slice(1)}</span>
          <span>{top.slice(0, 3).map(({ p, v }, i) => (
            <span key={p.id} className={p.id === me.id ? 'good' : ''}>{i ? ' · ' : ''}{['🥇', '🥈', '🥉'][i]} {p.name} {v}</span>
          ))}</span>
        </div>
      ))}
    </Card>
  );
}
