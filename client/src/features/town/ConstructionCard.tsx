// Building construction/upgrade card, Town Hall unlock list and idle collection.
import {
  BUILDING_DEFS, POST_RATES, STORAGE_HOURS, actions, buildDurationMs, effLevel, fmtDelta, isBuilding, isUnlocked, maxLevel, mineDepth,
  pendingProduction, postOf, scaleDelta, upgradeCost, workersAt, type BuildingId,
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

/** Passive output: who's posted here (more hands, more output), what's stored, collect. */
export function IdleCard({ ctx, id }: { ctx: Ctx; id: BuildingId }) {
  const { town, me, now, act } = ctx;
  const pending = pendingProduction(town, id, now);
  const workers = workersAt(town, id);
  const here = postOf(me) === id;
  const per = fmtDelta(scaleDelta(POST_RATES[id] ?? {}, effLevel(town.buildings[id], now)), '+');
  const collect = () => act((t) => actions.collect(t, Date.now()).town, `Collected ${fmtDelta(pending, '+')}`, `${me.name} collected ${fmtDelta(pending)}${workers.length ? ` — thanks to ${workers.map((w) => w.name).join(' & ')}'s work` : ''}`);
  const post = (to: BuildingId | null) => act((t) => actions.post(t, me.id, to, Date.now()),
    to ? `You're working at the ${BUILDING_DEFS[id].name}` : 'You left your post',
    to ? `${me.name} started working at the ${BUILDING_DEFS[id].name}` : undefined);
  return (
    <Card title="👷 At work here" sub={`each worker adds ${per}/h for the town · stores up to ${STORAGE_HOURS}h`}>
      <p>{workers.length ? workers.map((p) => p.name).join(', ') : 'Nobody right now.'}</p>
      <p>Stored: {fmtDelta(pending) || 'nothing yet'}</p>
      <div className="row">
        <button disabled={!Object.keys(pending).length} onClick={collect}>Collect</button>
        {here
          ? <button className="secondary" onClick={() => post(null)}>Stop working here</button>
          : <button className="secondary" onClick={() => post(id)}>{postOf(me) ? `Move here from the ${BUILDING_DEFS[postOf(me)!].name}` : 'Work here'}</button>}
      </div>
    </Card>
  );
}
