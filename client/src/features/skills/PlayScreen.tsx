// Full-screen mini-game for a skill at a tier; reports the run back through onDone.
import {
  BAG_SLOTS, bestDepth, dailyVein, inv, slotsUsed, RECIPES, SKILL_ICON, TIERS, craftResult, effLevel, maxCrafts, mineDepth, stats, type RunResult, type Skill,
} from '../../../../shared/game.ts';
import type { Ctx } from '../../App.tsx';
import { MineGame } from '../mine/MineGame.tsx';
import { Smelting } from '../crafting/Smelting.tsx';
import { Grinding } from '../crafting/Grinding.tsx';
import { Smithing } from '../crafting/Smithing.tsx';
import { Cooking } from '../crafting/Cooking.tsx';

const CRAFT_GAMES: Partial<Record<Skill, typeof Smelting>> = { smelting: Smelting, grinding: Grinding, blacksmithing: Smithing, cooking: Cooking };

export function PlayScreen({ ctx, skill, tier, onDone }: { ctx: Ctx; skill: Skill; tier: number; onDone: (r: RunResult) => void }) {
  const { town, me, now } = ctx;
  const st = stats(town, me.id, now);
  const Craft = CRAFT_GAMES[skill];
  const max = RECIPES[skill] ? maxCrafts(town.resources, RECIPES[skill]!) : 0;
  return (
    <div className="game-screen">
      <div className="row"><h2>{SKILL_ICON[skill]} {skill} — {TIERS[tier].name}</h2></div>
      {skill === 'mining' && <MineGame tier={tier} stats={st} depth={mineDepth(effLevel(town.buildings.mine, now))} seed={Math.floor(Math.random() * 1e6)}
        vein={dailyVein(town.code, now, mineDepth(effLevel(town.buildings.mine, now)))} bagFree={BAG_SLOTS - slotsUsed(inv(me).bag)} snacks={inv(me).bag.snack ?? 0} record={bestDepth(me)} onDone={onDone} />}
      {Craft && <Craft tier={tier} max={max} onDone={(n) => onDone(craftResult(skill, tier, n, st[`yield.${skill}`]))} />}
    </div>
  );
}
