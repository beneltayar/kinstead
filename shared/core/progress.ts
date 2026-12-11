// Generic progress actions: finishing a mini-game run, upgrading a personal tool.
import { addDelta } from './resources.ts';
import { toolCost, type RunResult, type Skill } from './skills.ts';
import { clone, pay, type Town } from './town.ts';
import { BAG_SLOTS, addItems, invMut, removeItems } from '../features/items/inventory.ts';
import { earnWages } from '../features/items/actions.ts';

export const progressActions = {
  applyRun(town: Town, meId: string, skill: Skill, r: RunResult, mentorMult: number): Town {
    const t = clone(town);
    pay(t, r.cost);
    addDelta(t.resources, r.gain);
    const me = t.players.find((p) => p.id === meId)!;
    const xp = Math.floor(r.xp * mentorMult);
    me.xp[skill] += xp;
    earnWages(me, xp);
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
