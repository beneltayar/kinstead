// Building construction/upgrade card, Town Hall unlock list and idle collection.
import {
  BUILDING_DEFS, actions, buildDurationMs, effLevel, fmtDelta, isBuilding, isUnlocked, maxLevel, mineDepth,
  pendingProduction, upgradeCost, type BuildingId,
} from '../../../../shared/game.ts';
import type { Ctx } from '../../App.tsx';
import { fmtDur } from '../../TownMap.tsx';
import { Card, CostButton, ProgressBar } from '../../ui/kit.tsx';

export function ConstructionCard({ ctx, id }: { ctx: Ctx; id: BuildingId }) {
  const { town, me, now, act } = ctx;
  const def = BUILDING_DEFS[id];
  const b = town.buildings[id];
  if (isBuilding(b, now)) {
    const total = buildDurationMs(id, b.level - 1);
    return (
      <Card title={`🏗️ ${b.level === 1 ? 'Under construction' : `Upgrading to level ${b.level}`}`}>
        <ProgressBar pct={100 * (1 - (b.readyAt - now) / total)} />
        <p>{fmtDur(b.readyAt - now)} left</p>
      </Card>
    );
  }
  if (!isUnlocked(town, id, now)) return <Card title={`🔒 Needs Town Hall level ${def.requires}`} />;
  if (b.level >= maxLevel(town, id, now))
    return <Card><p className="muted">{id === 'townhall' ? 'Max level reached.' : `Upgrade the Town Hall to go past level ${b.level}.`}</p></Card>;
  const upgrade = () => act(
    (t) => actions.startUpgrade(t, id, Date.now()),
    '🏗️ Construction started',
    `${me.name} ${b.level === 0 ? `started building the ${def.name}` : `started upgrading the ${def.name} to lv ${b.level + 1}`} 🏗️`,
  );
  return (
    <Card title={`🏘️ ${b.level === 0 ? 'Build' : `Upgrade to level ${b.level + 1}`}`} sub="shared by the whole town">
      {id === 'mine' && <p>Mine depth: {mineDepth(b.level)}m → {mineDepth(b.level + 1)}m</p>}
      <p>Time: {fmtDur(buildDurationMs(id, b.level))}</p>
      <CostButton cost={upgradeCost(id, b.level)} have={town.resources} onClick={upgrade}>
        {b.level === 0 ? 'Start building' : 'Start upgrade'}
      </CostButton>
    </Card>
  );
}

export function UnlocksCard({ ctx }: { ctx: Ctx }) {
  const lvl = effLevel(ctx.town.buildings.townhall, ctx.now);
  return (
    <Card title="Unlocks">
      {Object.entries(BUILDING_DEFS).filter(([, d]) => d.requires > 1).map(([k, d]) => (
        <p key={k}>{lvl >= d.requires ? '✅' : '🔒'} {d.name} — Town Hall {d.requires}</p>
      ))}
    </Card>
  );
}

export function IdleCard({ ctx, id }: { ctx: Ctx; id: BuildingId }) {
  const { town, me, now, act } = ctx;
  const pending = pendingProduction(town.buildings[id], id, now);
  const collect = () => act(
    (t) => actions.collect(t, Date.now()).town,
    `Collected ${fmtDelta(pending, '+')}`,
    `${me.name} collected ${fmtDelta(pending)}`,
  );
  return (
    <Card title="⛏️ Miners at work" sub={`shaft ${mineDepth(effLevel(town.buildings[id], now))}m deep`}>
      <p>Stored: {fmtDelta(pending) || 'nothing yet'}</p>
      <button disabled={!Object.keys(pending).length} onClick={collect}>Collect</button>
    </Card>
  );
}
