// This week's mine boss: everyone's dives wear it down.
import { bossOf, claimRaid, raidShare, fmtDelta, raidDamage, raidEndsAt, raidHp, raidOf, raidReward } from '../../../../shared/game.ts';
import type { Ctx } from '../../App.tsx';
import { fmtDur } from '../../TownMap.tsx';
import { Card, ProgressBar } from '../../ui/kit.tsx';

export function RaidCard({ ctx }: { ctx: Ctx }) {
  const { town, me, now, act } = ctx;
  const share = raidShare(town, me.id, now);
  const boss = bossOf(now);
  const r = raidOf(town, now);
  const hp = raidHp(town);
  const left = Math.max(0, hp - raidDamage(r));
  const name = (id: string) => town.players.find((p) => p.id === id)?.name ?? '?';
  const top = Object.entries(r.dmg).sort((a, b) => b[1] - a[1]).map(([id, d]) => `${name(id)} ${d}`).join(' · ');
  return (
    <Card title={`${boss.icon} ${boss.name}`} sub={r.doneAt ? 'beaten this week — a new one comes on Monday' : `lurks below for ${fmtDur(raidEndsAt(now) - now)} — every mining xp you bank is a hit`}>
      <ProgressBar pct={(100 * (hp - left)) / hp} />
      <p className="muted">{r.doneAt ? '✅ Beaten!' : `${left} / ${hp} hp left`} · 🎁 Town reward: {fmtDelta(raidReward(town), '+')}{top ? ` · hits: ${top}` : ''}</p>
      {share > 0 && <button onClick={() => act((t) => claimRaid(t, me.id, Date.now()), `💰 +${share} wages — your share of the win`)}>Claim your share · 💰{share}</button>}
    </Card>
  );
}
