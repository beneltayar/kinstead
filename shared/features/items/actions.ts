// Item actions: equip, use, craft, market, Town Hall storage, foraging, gifting wages.
import type { Resource } from '../../core/resources.ts';
import { clone, pay, type Player, type Town } from '../../core/town.ts';
import { hash01 } from '../../core/rng.ts';
import { TOWNHALL_MAX, effLevel, upgradeCost } from '../town/buildings.ts';
import { CRAFTS, FORAGE_LOOT, MARKET_BUY, SELL_PRICE, item, pickLoot, type Items, type Slot } from './defs.ts';
import { BAG_SLOTS, STORAGE_SLOTS, addItems, invMut, removeItems } from './inventory.ts';

const meOf = (t: Town, id: string) => t.players.find((p) => p.id === id)!;
/** What the town can sell: stock beyond what the next Town Hall upgrade needs. */
export const spare = (t: Town, r: Resource) => {
  const need = t.buildings.townhall.level < TOWNHALL_MAX ? upgradeCost('townhall', t.buildings.townhall.level)[r] ?? 0 : 0;
  return Math.max(0, Math.floor(t.resources[r] - need));
};

export const storageOf = (t: Town): Items => (t.storage ??= { items: {}, rev: 0 }).items;

/** Wages: your personal cut of what you produce (a fifth of the xp you earn). */
export const wagesFor = (xp: number) => Math.floor(xp / 5);
export function earnWages(p: Player, xp: number) { invMut(p).wages += wagesFor(xp); }

// Foraging: a few spots on the map hold an item for each 2-hour window; first to tap takes it.
export const FORAGE_SPOTS = 5;
export const FORAGE_WINDOW_MS = 2 * 3_600_000;
export const forageWindow = (now: number) => Math.floor(now / FORAGE_WINDOW_MS);
export function forageAt(code: string, window: number, spot: number): string | null {
  if (hash01(`${code}:f:${window}:${spot}`) > 0.7) return null;
  return pickLoot(FORAGE_LOOT, hash01(`${code}:fl:${window}:${spot}`));
}
export function forageLeft(t: Town, now: number) {
  const w = forageWindow(now);
  const taken = t.forage?.[w]?.taken ?? [];
  return Array.from({ length: FORAGE_SPOTS }, (_, s) => (taken.includes(s) ? null : forageAt(t.code, w, s)));
}

export const itemActions = {
  equip(town: Town, meId: string, id: string): Town {
    const t = clone(town);
    const inv = invMut(meOf(t, meId));
    const d = item(id);
    if (!d.slot) throw new Error(`${d.name} can't be equipped`);
    removeItems(inv.bag, { [id]: 1 });
    const prev = inv.equip[d.slot];
    if (prev) addItems(inv.bag, { [prev]: 1 }, BAG_SLOTS);
    inv.equip[d.slot] = id;
    return t;
  },
  unequip(town: Town, meId: string, slot: Slot): Town {
    const t = clone(town);
    const inv = invMut(meOf(t, meId));
    const id = inv.equip[slot];
    if (!id) throw new Error('Nothing equipped');
    addItems(inv.bag, { [id]: 1 }, BAG_SLOTS);
    delete inv.equip[slot];
    return t;
  },
  use(town: Town, meId: string, id: string, now: number): Town {
    const t = clone(town);
    const inv = invMut(meOf(t, meId));
    const d = item(id);
    if (!d.use?.boost) throw new Error(d.use?.energy ? 'Eat it in the mine' : `${d.name} can't be used`);
    removeItems(inv.bag, { [id]: 1 });
    inv.boosts = inv.boosts.filter((b) => b.until > now && b.id !== id);
    inv.boosts.push({ id, until: now + d.use.boost.ms });
    return t;
  },
  craft(town: Town, meId: string, out: string, now: number): Town {
    const t = clone(town);
    const r = CRAFTS.find((c) => c.out === out);
    if (!r) throw new Error('Unknown recipe');
    if (r.needs && effLevel(t.buildings[r.needs.building], now) < r.needs.level) throw new Error(`Needs ${r.needs.building} level ${r.needs.level}`);
    const inv = invMut(meOf(t, meId));
    if (inv.wages < r.wages) throw new Error('Not enough wages');
    const { slot, level } = item(out);
    // gear is an upgrade of what you wear: tier n needs tier n-1 equipped, which it replaces
    const worn = slot && inv.equip[slot];
    if (slot && (worn ? item(worn).level! : 0) !== level! - 1) throw new Error(level! > 1 ? `Equip a ${item(`${slot}:${level! - 1}`).name.toLowerCase()} first` : 'You already wear better');
    removeItems(inv.bag, r.items);
    inv.wages -= r.wages;
    if (slot) inv.equip[slot] = out;
    else addItems(inv.bag, { [out]: 1 }, BAG_SLOTS);
    return t;
  },
  /** Seeds bought with town coins go to the Town Hall storage; supplies bought with wages go to your bag. */
  buy(town: Town, meId: string, id: string, n: number, now: number): Town {
    const t = clone(town);
    const offer = MARKET_BUY.find((o) => o.id === id);
    if (!offer) throw new Error('Not for sale');
    if (effLevel(t.buildings.market, now) < 1) throw new Error('Build the Market first');
    if (offer.townhall && effLevel(t.buildings.townhall, now) < offer.townhall) throw new Error(`Needs Town Hall ${offer.townhall}`);
    if (offer.coins) {
      pay(t, { coins: offer.coins * n });
      addItems(storageOf(t), { [id]: n }, STORAGE_SLOTS, 'Town Hall storage');
    } else {
      const inv = invMut(meOf(t, meId));
      if (inv.wages < offer.wages! * n) throw new Error('Not enough wages');
      inv.wages -= offer.wages! * n;
      addItems(inv.bag, { [id]: n }, BAG_SLOTS);
    }
    return t;
  },
  sell(town: Town, res: keyof typeof SELL_PRICE, n: number, now: number): Town {
    const t = clone(town);
    if (effLevel(t.buildings.market, now) < 1) throw new Error('Build the Market first');
    const coins = Math.floor(n * SELL_PRICE[res]);
    if (coins < 1) throw new Error('Sell more to earn a coin');
    if (n > spare(t, res)) throw new Error('The Town Hall still needs that');
    pay(t, { [res as Resource]: n });
    t.resources.coins += coins;
    return t;
  },
  deposit(town: Town, meId: string, id: string, n: number): Town {
    const t = clone(town);
    removeItems(invMut(meOf(t, meId)).bag, { [id]: n });
    addItems(storageOf(t), { [id]: n }, STORAGE_SLOTS, 'Town Hall storage');
    return t;
  },
  take(town: Town, meId: string, id: string, n: number): Town {
    const t = clone(town);
    removeItems(storageOf(t), { [id]: n });
    addItems(invMut(meOf(t, meId)).bag, { [id]: n }, BAG_SLOTS);
    return t;
  },
  forage(town: Town, meId: string, spot: number, now: number): Town {
    const t = clone(town);
    const id = forageLeft(t, now)[spot];
    if (!id) throw new Error('Someone got there first');
    addItems(invMut(meOf(t, meId)).bag, { [id]: 1 }, BAG_SLOTS);
    const w = forageWindow(now);
    t.forage = { ...t.forage, [w]: { taken: [...(t.forage?.[w]?.taken ?? []), spot], rev: t.forage?.[w]?.rev ?? 0 } };
    return t;
  },
  gift(town: Town, meId: string, toId: string, wages: number): Town {
    const t = clone(town);
    const from = invMut(meOf(t, meId));
    if (wages <= 0 || from.wages < wages) throw new Error('Not enough wages');
    from.wages -= wages;
    invMut(meOf(t, toId)).wages += wages;
    return t;
  },
};
