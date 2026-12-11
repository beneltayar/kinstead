// A player's bag, equipment, wages (personal currency) and active boosts, kept in player.state.inv.
import type { Player } from '../../core/town.ts';
import { item, type Items, type Slot } from './defs.ts';

export interface Inv {
  bag: Items;
  equip: Partial<Record<Slot, string>>;
  wages: number;
  boosts: { id: string; until: number }[];
}
export const BAG_SLOTS = 12;
export const STORAGE_SLOTS = 40;

/** The player's inventory (older players: tool levels become equipped gear). */
export function inv(p: Player): Inv {
  const s = p.state.inv as Inv | undefined;
  if (s) return s;
  const equip: Inv['equip'] = {};
  if (p.tools.mining > 0) equip.pickaxe = `pickaxe:${Math.min(6, p.tools.mining)}`;
  if (p.tools.farming > 0) equip.hoe = `hoe:${Math.min(6, p.tools.farming)}`;
  return { bag: {}, equip, wages: 0, boosts: [] };
}
/** Mutable inventory on a (cloned) player. */
export function invMut(p: Player): Inv {
  const i = structuredClone(inv(p));
  p.state = { ...p.state, inv: i };
  return i;
}

export const slotsUsed = (items: Items) =>
  Object.entries(items).reduce((n, [id, c]) => n + (c > 0 ? Math.ceil(c / item(id).stack) : 0), 0);
export const fits = (items: Items, add: Items, slots: number) => {
  const next = { ...items };
  for (const [id, c] of Object.entries(add)) next[id] = (next[id] ?? 0) + c;
  return slotsUsed(next) <= slots;
};
export const hasItems = (items: Items, need: Items) => Object.entries(need).every(([id, c]) => (items[id] ?? 0) >= c);

export function addItems(items: Items, add: Items, slots: number, where = 'Your bag') {
  if (!fits(items, add, slots)) throw new Error(`${where} is full`);
  for (const [id, c] of Object.entries(add)) items[id] = (items[id] ?? 0) + c;
}
export function removeItems(items: Items, take: Items) {
  if (!hasItems(items, take)) throw new Error('Missing items');
  for (const [id, c] of Object.entries(take)) {
    items[id] -= c;
    if (items[id] <= 0) delete items[id];
  }
}
export const fmtItems = (items: Items) =>
  Object.entries(items).filter(([, c]) => c).map(([id, c]) => `${c}${item(id).icon}`).join(' ');
