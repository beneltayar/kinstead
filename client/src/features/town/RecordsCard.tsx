// Hall of fame: everyone's best single run per skill, and the deepest dive — friendly rivalry, no new state.
import { SKILLS, SKILL_ICON, bestDepth, bestRun, type Player } from '../../../../shared/game.ts';
import type { Ctx } from '../../App.tsx';
import { Card } from '../../ui/kit.tsx';

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export function RecordsCard({ ctx }: { ctx: Ctx }) {
  const { town, me } = ctx;
  const records: { label: string; unit: string; value: (p: Player) => number }[] = [
    ...SKILLS.map((s) => ({ label: `${SKILL_ICON[s]} ${cap(s)}`, unit: '', value: (p: Player) => bestRun(p, s) })),
    { label: '⬇ Deepest dive', unit: 'm', value: bestDepth },
  ];
  const rows = records.map((r) => ({ ...r, top: town.players.map((p) => ({ p, v: r.value(p) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v) }))
    .filter((r) => r.top.length);
  if (!rows.length) return null;
  return (
    <Card title="🏆 Hall of fame" sub="best single run in each skill — beat a friend's record">
      {rows.map(({ label, unit, top }) => (
        <div key={label} className="row">
          <span>{label}</span>
          <span>{top.slice(0, 3).map(({ p, v }, i) => (
            <span key={p.id} className={p.id === me.id ? 'good' : ''}>{i ? ' · ' : ''}{['🥇', '🥈', '🥉'][i]} {p.name} {v}{unit}</span>
          ))}</span>
        </div>
      ))}
    </Card>
  );
}
