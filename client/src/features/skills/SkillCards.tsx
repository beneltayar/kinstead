// Per-skill cards: level + mentoring + play buttons, personal tool, perks.
import {
  ONE_SHOT_PERKS, PERKS, PERK_DEFS, RECIPES, RES_ICON, SKILL_ICON, TIERS, TOOL_NAMES, TOOL_SKILLS, inv, item, actions,
  bestMentor, bestDepth, bestRun, fmtDelta, levelFromXp, maxCrafts, perkEffect, perkLevel, perkNextAt, perkUnlockLevel, stats, toolCost,
  xpForLevel, type Skill,
} from '../../../../shared/game.ts';
import type { Ctx } from '../../App.tsx';
import { Card, ProgressBar } from '../../ui/kit.tsx';

const pctBetween = (v: number, lo: number, hi: number) => ((v - lo) / (hi - lo)) * 100;

export function SkillCard({ ctx, skill, onPlay }: { ctx: Ctx; skill: Skill; onPlay: (tier: number) => void }) {
  const { town, me } = ctx;
  const xp = me.xp[skill];
  const sl = levelFromXp(xp);
  const m = bestMentor(town, me.id, skill);
  const teaching = town.players.some((p) => p.id !== me.id && levelFromXp(p.xp[skill]) < sl);
  const recipe = RECIPES[skill];
  const canMake = recipe ? maxCrafts(town.resources, recipe) : Infinity;
  const next = TIERS.find((t) => sl < t.minLevel);
  return (
    <Card title={`${SKILL_ICON[skill]} Your ${skill} — level ${sl}`}>
      <ProgressBar pct={pctBetween(xp, xpForLevel(sl), xpForLevel(sl + 1))} />
      {m.mentor
        ? <p className="good">🎓 Mentored by {m.mentor.name} (lv {levelFromXp(m.mentor.xp[skill])}): +{(m.mult - 1) * 100}% xp</p>
        : teaching && <p className="muted">🎓 You're the town's best — you're mentoring the others.</p>}
      {skill !== 'farming' && (
        <>
          <div className="tiers">
            {TIERS.map((t, i) => sl >= t.minLevel && (
              <button key={t.name} disabled={canMake === 0} onClick={() => onPlay(i)}>▶ {t.name} ×{t.rewardMult}</button>
            ))}
          </div>
          {next && <small className="muted">🔒 Next: {next.name} at level {next.minLevel}</small>}
        </>
      )}
      {bestRun(me, skill) > 0 && <p className="muted">🏆 Your best run: {bestRun(me, skill)}{skill === 'mining' && bestDepth(me) > 0 && ` · deepest dive ${bestDepth(me)}m`} — beat it!</p>}
      {recipe && <p className="muted">Recipe: {fmtDelta(recipe.input)} → {fmtDelta(recipe.output)} · you can make {canMake}</p>}
    </Card>
  );
}

export function ToolCard({ ctx, skill }: { ctx: Ctx; skill: Skill }) {
  const { town, me, now, act } = ctx;
  const i = inv(me);
  const gearSlot = skill === 'mining' ? 'pickaxe' : skill === 'farming' ? 'hoe' : null;
  if (gearSlot) {
    const id = i.equip[gearSlot];
    return (
      <Card title={`🎒 Your ${gearSlot}`} sub="equipment — craft better ones at the Town Hall workbench">
        <p>{id ? <>{item(id).icon} <b>{item(id).name}</b> — {item(id).blurb}</> : <>No {gearSlot} yet: bare hands. Craft one from 🪵 wood at the Town Hall.</>}</p>
      </Card>
    );
  }
  if (!TOOL_SKILLS.includes(skill)) return null;
  const tool = me.tools[skill];
  const cost = toolCost(skill, tool);
  const y = stats(town, me.id, now)[`yield.${skill}`];
  const upgrade = () => act(
    (t) => actions.upgradeTool(t, me.id, skill),
    `${TOOL_NAMES[skill]} upgraded!`,
    `${me.name} upgraded their ${TOOL_NAMES[skill]} to lv ${tool + 1}`,
  );
  return (
    <Card title={`🎒 Your ${TOOL_NAMES[skill]}`} sub="personal · paid with your 💰 wages">
      <button className="secondary" disabled={i.wages < cost} onClick={upgrade}>
        lv {tool} (×{y.toFixed(2)} yield) → upgrade · 💰 {cost}
      </button>
    </Card>
  );
}

export function PerksCard({ ctx, skill }: { ctx: Ctx; skill: Skill }) {
  const { me } = ctx;
  const perks = PERKS.filter((k) => PERK_DEFS[k].skill === skill);
  if (!perks.length) return null;
  return (
    <Card title="⭐ Skill perks" sub={`level up automatically with your ${skill}`}>
      {perks.map((k) => {
        const d = PERK_DEFS[k];
        const lv = perkLevel(k, me);
        const nextAt = perkNextAt(k, me);
        const oneShot = ONE_SHOT_PERKS.includes(k);
        const pct = pctBetween(me.xp[skill], xpForLevel(perkUnlockLevel(k, lv)), xpForLevel(nextAt));
        return (
          <div key={k} className="perk">
            <div className="perk-head">
              <span>{d.icon} <b>{d.name}</b></span>
              <span className="badge">{oneShot ? (lv ? 'Unlocked' : 'Locked') : `Lv ${lv}`}</span>
            </div>
            {!(oneShot && lv) && <ProgressBar thin pct={pct} />}
            <small>{oneShot
              ? (lv ? <>✅ {d.blurb}</> : <>🔒 {d.blurb} — unlocks at {skill} lv {perkUnlockLevel(k, 1)}</>)
              : <>{perkEffect(k, lv)} → <b>{perkEffect(k, lv + 1)}</b> at {skill} lv {nextAt}</>}</small>
          </div>
        );
      })}
    </Card>
  );
}
