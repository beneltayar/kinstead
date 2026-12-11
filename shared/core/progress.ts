// Generic progress actions: finishing a mini-game run, upgrading a personal tool.
import { addDelta } from './resources.ts';
import { toolCost, type RunResult, type Skill } from './skills.ts';
import { clone, pay, type Town } from './town.ts';
import { BAG_SLOTS, addItems, invMut, removeItems } from '../features/items/inventory.ts';
import { earnWages } from '../features/items/actions.ts';

/** Your best single run in a skill (raw xp, before bonuses) — beat it for a celebration. */
export const bestRun = (p: Town['players'][number], s: Skill) => ((p.state.best as Record<string, number> | undefined)?.[s] ?? 0);

/** Deepest you've ever dug (m). */
export const bestDepth = (p: Town['players'][number]) => ((p.state.best as Record<string, number> | undefined)?.depth ?? 0);

export const progressActions = {
  applyRun(town: Town, meId: string, skill: Skill, r: RunResult, mentorMult: number): Town {
    const t = clone(town);
    pay(t, r.cost);
    addDelta(t.resources, r.gain);
    const me = t.players.find((p) => p.id === meId)!;
    const xp = Math.floor(r.xp * mentorMult);
    me.xp[skill] += xp;
    earnWages(me, xp);
    if (r.xp > bestRun(me, skill)) me.state = { ...me.state, best: { ...(me.state.best as object), [skill]: r.xp } };
    if ((r.depth ?? 0) > bestDepth(me)) me.state = { ...me.state, best: { ...(me.state.best as object), depth: r.depth } };
    const inv = invMut(me);
    if (r.used) removeItems(inv.bag, r.used);
    if (r.items) addItems(inv.bag, r.items, BAG_SLOTS);
    return t;
  },

  upgradeTool(town: Town, meId: string, key: Skill): Town {
    const t = clone(town);
    const me = t.players.find((p) => p.id === meId)!;
    const inv = invMut(me);
    const cost = toolCost(key, me.tools[key]);
    if (inv.wages < cost) throw new Error('Not enough wages');
    inv.wages -= cost;
    me.tools[key]++;
    return t;
  },
};
