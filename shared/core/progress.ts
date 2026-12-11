// Generic progress actions: finishing a mini-game run, upgrading a personal tool.
import { addDelta } from './resources.ts';
import { toolCost, type RunResult, type Skill } from './skills.ts';
import { clone, pay, type Town } from './town.ts';

export const progressActions = {
  applyRun(town: Town, meId: string, skill: Skill, r: RunResult, mentorMult: number): Town {
    const t = clone(town);
    pay(t, r.cost);
    addDelta(t.resources, r.gain);
    t.players.find((p) => p.id === meId)!.xp[skill] += Math.floor(r.xp * mentorMult);
    return t;
  },

  upgradeTool(town: Town, meId: string, key: Skill): Town {
    const t = clone(town);
    const me = t.players.find((p) => p.id === meId)!;
    pay(t, toolCost(key, me.tools[key]));
    me.tools[key]++;
    return t;
  },
};
