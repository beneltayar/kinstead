// Town Hall: shared storage (take / auto-used seeds) and the workbench (craft gear and supplies).
import { BAG_SLOTS, BUILDING_DEFS, CRAFTS, actions, effLevel, fits, fmtItems, hasItems, inv, item } from '../../../../shared/game.ts';
import type { Ctx } from '../../App.tsx';
import { Card } from '../../ui/kit.tsx';

export function StorageCard({ ctx }: { ctx: Ctx }) {
  const { town, me, act } = ctx;
  const items = town.storage?.items ?? {};
  const bag = inv(me).bag;
  return (
    <Card title="📦 Town storage" sub="shared — anyone can take; seeds here are used when anyone plants">
      {!Object.keys(items).length && <p className="muted">Empty. Put items here from your bag, or buy seeds at the Market.</p>}
      <div className="item-grid">
        {Object.entries(items).map(([id, n]) => {
          // phones: one tap takes as many as your bag holds, up to 5 (others share this storage)
          let k = Math.min(n, 5);
          while (k > 0 && !fits(bag, { [id]: k }, BAG_SLOTS)) k--;
          return (
            <div key={id} className="item">
              <span className="icon">{item(id).icon}</span>
              <b>{item(id).name} ×{n}</b>
              <button className="secondary small" disabled={k <= 0} onClick={() => act((t) => actions.take(t, me.id, id, k), `Took ${k}${item(id).icon}`)}>Take {Math.max(k, 1)}</button>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

export function WorkbenchCard({ ctx }: { ctx: Ctx }) {
  const { town, me, now, act } = ctx;
  const i = inv(me);
  // each gear slot shows only its next upgrade (it replaces what you wear), plus supplies
  const shown = CRAFTS.filter((c) => {
    const d = item(c.out);
    return !d.slot || c.out === `${d.slot}:${(i.equip[d.slot] ? item(i.equip[d.slot]!).level! : 0) + 1}`;
  });
  return (
    <Card title="🔨 Workbench" sub="your own items and 💰 wages — gear upgrades what you wear; better tiers need the Forge">
      <div className="item-grid">
        {shown.map((c) => {
          const d = item(c.out);
          const needOk = !c.needs || effLevel(town.buildings[c.needs.building], now) >= c.needs.level;
          const ok = needOk && hasItems(i.bag, c.items) && i.wages >= c.wages && (!!d.slot || fits(i.bag, { [c.out]: 1 }, BAG_SLOTS));
          return (
            <div key={c.out} className="item">
              <span className="icon">{d.icon}</span>
              <b>{d.name}</b>
              <small>{d.blurb}</small>
              <small>{fmtItems(c.items)} · 💰{c.wages}{c.needs && ` · ${BUILDING_DEFS[c.needs.building].name} ${c.needs.level}`}</small>
              <button className="small" disabled={!ok} onClick={() => act((t) => actions.craft(t, me.id, c.out, Date.now()), d.slot ? `Upgraded to ${d.icon} ${d.name} (equipped)` : `Crafted ${d.icon} ${d.name}`)}>{d.slot && d.level! > 1 ? 'Upgrade' : 'Craft'}</button>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
