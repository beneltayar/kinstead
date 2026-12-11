// Your bag: wages, equipped gear, items (equip / use / store in the Town Hall), active boosts, gifts.
import { useState } from 'react';
import { BAG_SLOTS, SLOTS, actions, inv, item, slotsUsed } from '../../../../shared/game.ts';
import type { Ctx } from '../../App.tsx';
import { fmtDur } from '../../TownMap.tsx';
import { Card } from '../../ui/kit.tsx';

export function BagPanel({ ctx, onClose }: { ctx: Ctx; onClose: () => void }) {
  const { town, me, now, act } = ctx;
  const i = inv(me);
  const [giftTo, setGiftTo] = useState(town.players.find((p) => p.id !== me.id)?.id ?? '');
  const [giftN, setGiftN] = useState(10);
  const boosts = i.boosts.filter((b) => b.until > now);
  const storeOk = town.buildings.townhall.level > 0;
  return (
    <div className="panel">
      <div className="row">
        <button className="secondary" onClick={onClose}>← Town</button>
        <h2>🎒 Your bag <small>{slotsUsed(i.bag)}/{BAG_SLOTS} slots · 💰 {i.wages} wages</small></h2>
        <span />
      </div>
      <p className="muted">💰 Wages are yours: a fifth of the xp you earn. Spend them on gear and supplies. 🪙 Coins belong to the town.</p>

      <Card title="Equipped" sub="your gear adds to your stats">
        <div className="item-grid">
          {SLOTS.map((s) => {
            const id = i.equip[s];
            return (
              <div key={s} className={`item ${id ? '' : 'empty'}`}>
                <span className="icon">{item(id ?? `${s}:1`).icon}</span>
                <b>{id ? item(id).name : `No ${s}`}</b>
                {id && <small>{item(id).blurb}</small>}
                {id && <button className="secondary small" onClick={() => act((t) => actions.unequip(t, me.id, s), 'Unequipped')}>Unequip</button>}
              </div>
            );
          })}
        </div>
      </Card>

      <Card title="Items" sub={`${slotsUsed(i.bag)}/${BAG_SLOTS} slots — when full you can't pick anything up`}>
        {!Object.keys(i.bag).length && <p className="muted">Empty. Forage on the map, open chests in the mine, craft at the Town Hall or buy at the Market.</p>}
        <div className="item-grid">
          {Object.entries(i.bag).map(([id, n]) => {
            const d = item(id);
            return (
              <div key={id} className="item">
                <span className="icon">{d.icon}</span>
                <b>{d.name} ×{n}</b>
                <small>{d.blurb}</small>
                <div className="item-actions">
                  {d.slot && <button className="small" onClick={() => act((t) => actions.equip(t, me.id, id), `Equipped ${d.name}`)}>Equip</button>}
                  {d.use?.boost && <button className="small" onClick={() => act((t) => actions.use(t, me.id, id, Date.now()), `${d.icon} ${d.blurb}`)}>Use</button>}
                  {storeOk && <button className="secondary small" onClick={() => act((t) => actions.deposit(t, me.id, id, n), `Stored ${n}${d.icon} in the Town Hall`)}>To Town Hall</button>}
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {boosts.length > 0 && (
        <Card title="Active boosts">
          {boosts.map((b) => <p key={b.id}>{item(b.id).icon} {item(b.id).blurb} — {fmtDur(b.until - now)} left</p>)}
        </Card>
      )}

      {town.players.length > 1 && (
        <Card title="🎁 Gift wages" sub="help a friend afford their gear">
          <div className="row">
            <select value={giftTo} onChange={(e) => setGiftTo(e.target.value)}>
              {town.players.filter((p) => p.id !== me.id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <input type="number" min={1} value={giftN} onChange={(e) => setGiftN(Math.max(1, Number(e.target.value)))} style={{ width: 80 }} />
            <button disabled={i.wages < giftN || !giftTo} onClick={() => act((t) => actions.gift(t, me.id, giftTo, giftN), `Gave ${giftN} 💰`, `${me.name} gifted ${giftN} 💰 wages to ${town.players.find((p) => p.id === giftTo)?.name}`)}>
              Give 💰 {giftN}
            </button>
          </div>
        </Card>
      )}
    </div>
  );
}
