// Inside a building: composes the cards for that building and its skill.
import { useState } from 'react';
import { BUILDING_DEFS, POST_RATES, actions, bestDepth, bestRun, bossOf, effLevel, fmtDelta, hitRaid, raidOf, raidReward, stats, type BuildingId, type RunResult, type Skill } from '../../shared/game.ts';
import type { Ctx } from './App.tsx';
import { FarmView } from './features/farm/FarmView.tsx';
import { ConstructionCard, IdleCard, UnlocksCard } from './features/town/ConstructionCard.tsx';
import { PerksCard, SkillCard, ToolCard } from './features/skills/SkillCards.tsx';
import { PlayScreen } from './features/skills/PlayScreen.tsx';
import { StorageCard, WorkbenchCard } from './features/items/TownHallCards.tsx';
import { MarketCards } from './features/items/MarketCards.tsx';
import { ProjectsCard } from './features/projects/ProjectsCard.tsx';
import { RecordsCard } from './features/town/RecordsCard.tsx';
import { RaidCard } from './features/raids/RaidCard.tsx';

interface Props { ctx: Ctx; id: BuildingId; onClose: () => void; setFullscreen: (f: boolean) => void }

export function BuildingPanel({ ctx, id, onClose, setFullscreen }: Props) {
  const { town, me, now, act } = ctx;
  const def = BUILDING_DEFS[id];
  const lvl = effLevel(town.buildings[id], now);
  const skill = def.skill;
  const [playing, setPlaying] = useState<number | null>(null); // tier

  const play = (tier: number | null) => { setPlaying(tier); setFullscreen(tier !== null); };
  const finishRun = (s: Skill, r: RunResult) => {
    play(null);
    if (r.xp <= 0 && !Object.keys(r.gain).length) return;
    const mm = stats(town, me.id, Date.now())[`xp.${s}`];
    const best = bestRun(me, s);
    const record = best > 0 && r.xp > best;
    const deeper = bestDepth(me) > 0 && (r.depth ?? 0) > bestDepth(me);
    act(
      (t) => actions.applyRun(t, me.id, s, r, mm),
      `${record ? '🏆 New personal best! ' : ''}${deeper ? `⬇ Deepest ever: ${r.depth}m! ` : ''}${fmtDelta(r.gain, '+')} · +${Math.floor(r.xp * mm)} xp${mm > 1 ? ` (×${mm.toFixed(1)})` : ''}`,
      record ? `🏆 ${me.name} set a new ${s} record: ${r.xp} (was ${best})` : deeper ? `⬇ ${me.name} dug deeper than ever: ${r.depth}m` : undefined,
    );
    // the raid hit is its own write: if two hits clash, only the hit is lost, never the dive
    const hit = s === 'mining' ? Math.floor(r.xp * mm) : 0, now = Date.now(), boss = bossOf(now);
    const beats = hit > 0 && !raidOf(town, now).doneAt && !!raidOf(hitRaid(town, me.id, hit, now), now).doneAt;
    if (hit > 0) act((t) => hitRaid(t, me.id, hit, now), undefined,
      beats ? `${boss.icon} ${me.name} landed the final blow on the ${boss.name}! The town gets ${fmtDelta(raidReward(town), '+')}` : undefined);
  };

  if (skill && playing !== null) return <PlayScreen ctx={ctx} skill={skill} tier={playing} onDone={(r) => finishRun(skill, r)} />;

  return (
    <div className="panel">
      <div className="row">
        <button className="secondary" onClick={onClose}>← Town</button>
        <h2>{def.name} <small>{lvl > 0 ? `level ${lvl}` : 'not built'}</small></h2>
        <span />
      </div>
      {lvl === 0 && <p className="muted">{def.blurb}</p>}
      {/* play first: the game and what you do here, then upgrades and stats */}
      {skill && lvl > 0 && <SkillCard ctx={ctx} skill={skill} onPlay={play} />}
      {skill === 'mining' && lvl > 0 && <RaidCard ctx={ctx} />}
      {skill === 'farming' && lvl > 0 && <FarmView ctx={ctx} />}
      {lvl > 0 && POST_RATES[id] && <IdleCard ctx={ctx} id={id} />}
      {id === 'townhall' && lvl > 0 && <><ProjectsCard ctx={ctx} /><StorageCard ctx={ctx} /><WorkbenchCard ctx={ctx} /><RecordsCard ctx={ctx} /></>}
      {id === 'market' && lvl > 0 && <MarketCards ctx={ctx} />}
      <ConstructionCard ctx={ctx} id={id} />
      {skill && lvl > 0 && <><ToolCard ctx={ctx} skill={skill} /><PerksCard ctx={ctx} skill={skill} /></>}
      {id === 'townhall' && lvl > 0 && <UnlocksCard ctx={ctx} />}
    </div>
  );
}
