// "What should I do next?" — a few concrete goals for this check-in, from quick to big.
import { RES_ICON, type Resource } from '../core/resources.ts';
import { SKILLS, SKILL_ICON, TIERS, levelFromXp, xpForLevel } from '../core/skills.ts';
import type { Player, Town } from '../core/town.ts';
import { BUILDING_DEFS, SKILL_BUILDING, type BuildingId, TOWNHALL_MAX, effLevel, postOf, isBuilding, upgradeCost } from './town/buildings.ts';
import { VEIN_SIZE, dailyVein } from './mine/engine.ts';
import { mineDepth } from './mine/defs.ts';
import { SEEDS } from './farm/defs.ts';
import { SEASON_BONUS, inSeason } from './farm/actions.ts';
import { forageLeft } from './items/actions.ts';
import { PROJECTS, PROJECT_IDS, isDone, projectProgress } from './projects/projects.ts';
import { bossOf, raidDamage, raidHp, raidOf, raidShare } from './raids/raids.ts';

/** Where each resource comes from (for 'most needed' hints). */
const PRODUCER: Partial<Record<Resource, BuildingId>> = {
  stone: 'mine', ore: 'mine', gems: 'mine', wheat: 'farm', coins: 'market', bars: 'smelter', flour: 'mill', gear: 'forge', meals: 'kitchen',
};

export interface Goal { icon: string; text: string; pct?: number; kind: 'now' | 'today' | 'week'; open?: string }

export function goals(t: Town, me: Player, now: number): Goal[] {
  const out: Goal[] = [];
  // first steps for a new player
  const untried = SKILLS.find((s) => !me.xp[s] && effLevel(t.buildings[SKILL_BUILDING[s]], now) > 0);
  // the weekly boss, once it's close: a last push is a fun shared moment
  const raid = raidOf(t, now), hp = raidHp(t), left = hp - raidDamage(raid);
  if (raidShare(t, me.id, now)) out.push({ icon: '💰', text: `The ${bossOf(now).name} is beaten — claim your share at the Mine`, kind: 'now', open: 'mine' });
  if (!raid.doneAt && left <= hp / 4) out.push({ icon: bossOf(now).icon, text: `The ${bossOf(now).name} is down to ${left} hp — one more dive could finish it`, kind: 'now', pct: 1 - left / hp, open: 'mine' });
  if (untried) out.push({ icon: SKILL_ICON[untried], text: `Start here: try the ${BUILDING_DEFS[SKILL_BUILDING[untried]].name} — ${BUILDING_DEFS[SKILL_BUILDING[untried]].blurb}`, kind: 'now', open: SKILL_BUILDING[untried] });
  if (!postOf(me) && effLevel(t.buildings.mine, now) > 0)
    out.push({ icon: '👷', text: 'Pick a building to work at — it makes extra for the town while you\'re away', kind: 'today', open: 'mine' });
  // now (farm and mine needs already show on the map)
  const mineLvl = effLevel(t.buildings.mine, now);
  if (mineLvl > 0) {
    const v = dailyVein(t.code, now, mineDepth(mineLvl));
    out.push({ icon: '🟠', text: `Today's rich ore vein: ${v}–${v + VEIN_SIZE}m deep`, kind: 'now', open: 'mine' });
  }
  const forage = forageLeft(t, now).filter(Boolean).length;
  if (forage) out.push({ icon: '🌿', text: `${forage} forage spot${forage > 1 ? 's' : ''} on the map`, kind: 'now' });

  // today: the next Town Hall
  const th = t.buildings.townhall;
  if (isBuilding(th, now)) out.push({ icon: '🏗️', text: `Town Hall ${th.level} is being built`, kind: 'today' });
  else if (th.level < TOWNHALL_MAX) {
    const cost = upgradeCost('townhall', th.level);
    const parts = Object.entries(cost) as [Resource, number][];
    const pct = parts.reduce((a, [r, n]) => a + Math.min(1, t.resources[r] / n), 0) / parts.length;
    const missing = parts.filter(([r, n]) => t.resources[r] < n).sort((a, b) => t.resources[a[0]] / a[1] - t.resources[b[0]] / b[1]);
    const short = missing.slice(0, 3).map(([r, n]) => `${n - Math.floor(t.resources[r])}${RES_ICON[r]}`).join(' ') + (missing.length > 3 ? ` +${missing.length - 3} more` : '');
    const unlocks = Object.values(BUILDING_DEFS).filter((d) => d.requires === th.level + 1).map((d) => d.name).join(', ');
    // point at the building that makes what the town is shortest of (if it's built)
    const [worst] = missing[0] ?? [];
    const maker = worst && PRODUCER[worst] && effLevel(t.buildings[PRODUCER[worst]], now) > 0 ? PRODUCER[worst] : undefined;
    out.push({
      icon: '🏛️', kind: 'today', pct, open: maker ?? 'townhall',
      text: `Town Hall ${th.level + 1}${unlocks ? ` (unlocks ${unlocks})` : ''}${short ? ` — need ${short}` : ' — ready to build!'}${maker ? ` · most needed: ${RES_ICON[worst!]} at the ${BUILDING_DEFS[maker].name}` : ''}`,
    });
  }
  // today: your closest skill tier
  const next = SKILLS.filter((s) => effLevel(t.buildings[SKILL_BUILDING[s]], now) > 0).flatMap((s) => {
    const l = levelFromXp(me.xp[s]);
    const tier = TIERS.find((x) => x.minLevel > l);
    return tier ? [{ s, tier, l, pct: me.xp[s] / xpForLevel(tier.minLevel) }] : [];
  }).sort((a, b) => b.pct - a.pct)[0];
  if (next && !untried) out.push({ icon: SKILL_ICON[next.s], text: `${next.s[0].toUpperCase() + next.s.slice(1)} ${next.tier.name} at level ${next.tier.minLevel} (you're ${next.l})`, kind: 'today', pct: next.pct });

  // week: the town project
  const proj = PROJECT_IDS.find((id) => !isDone(t, id) && effLevel(th, now) >= PROJECTS[id].townhall);
  if (proj) out.push({ icon: PROJECTS[proj].icon, text: `Town project: ${PROJECTS[proj].name} — ${PROJECTS[proj].reward.toLowerCase()}`, kind: 'week', pct: projectProgress(t, proj), open: 'townhall' });
  // lowest priority: drops off first when the list is full
  if (effLevel(t.buildings.farm, now) > 0) {
    const c = SEEDS[inSeason(now)];
    out.push({ icon: c.icon, text: `In season this week: ${c.name} — ×${SEASON_BONUS} harvest`, kind: 'week', open: 'farm' });
  }
  // keep the list short (it sits above the map on phones): at most two 'now' goals, four in all
  const nows = out.filter((g) => g.kind === 'now').slice(0, 2);
  return [...nows, ...out.filter((g) => g.kind !== 'now')].slice(0, 4);
}
