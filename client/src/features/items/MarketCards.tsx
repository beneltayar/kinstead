// Market: buy seeds (town 🪙 coins → Town Hall storage) and supplies (your 💰 wages → bag); sell goods for coins.
import { BAG_SLOTS, MARKET_BUY, RES_ICON, SELL_PRICE, actions, effLevel, fits, inv, item, spare } from '../../../../shared/game.ts';
import type { Ctx } from '../../App.tsx';
import { Card } from '../../ui/kit.tsx';

export function MarketCards({ ctx }: { ctx: Ctx }) {
  const { town, me, now, act } = ctx;
  const i = inv(me);
  const th = effLevel(town.buildings.townhall, now);
  return (
    <>
      <Card title="🛒 Buy" sub="seeds with town 🪙 (go to Town Hall storage) · supplies with your 💰 (go to your bag)">
        <div className="item-grid">
          {MARKET_BUY.map((o) => {
            const d = item(o.id);
            const locked = o.townhall && th < o.townhall;
            const ok = !locked && (o.coins ? town.resources.coins >= o.coins : i.wages >= o.wages! && fits(i.bag, { [o.id]: 1 }, BAG_SLOTS));
            return (
              <div key={o.id} className="item">
                <span className="icon">{d.icon}</span>
                <b>{d.name}</b>
                <small>{locked ? `🔒 Town Hall ${o.townhall}` : d.blurb}</small>
                <button className="small" disabled={!ok} onClick={() => act((t) => actions.buy(t, me.id, o.id, 1, Date.now()), `Bought ${d.icon}`)}>
                  {o.coins ? `🪙 ${o.coins}` : `💰 ${o.wages}`}
                </button>
              </div>
            );
          })}
        </div>
      </Card>
      <Card title="💱 Sell for town coins" sub="everyone's 🪙 — only what the next Town Hall doesn't need (spare) can be sold">
        <div className="item-grid">
          {(Object.keys(SELL_PRICE) as (keyof typeof SELL_PRICE)[]).map((r) => {
            const per = SELL_PRICE[r];
            const lot = per >= 1 ? 1 : Math.round(1 / per) * 5;
            const left = spare(town, r); // never what the next Town Hall still needs
            return (
              <div key={r} className="item">
                <span className="icon">{RES_ICON[r]}</span>
                <b>{r}</b>
                <small>{lot} → 🪙 {Math.floor(lot * per)} · spare {left}</small>
                <button className="secondary small" disabled={left < lot} onClick={() => act((t) => actions.sell(t, r, lot, Date.now()), `Sold ${lot}${RES_ICON[r]}`)}>Sell {lot}</button>
              </div>
            );
          })}
        </div>
      </Card>
    </>
  );
}
