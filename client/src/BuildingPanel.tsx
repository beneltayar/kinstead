// Inside a building: construction, its skill, tool and mini-game.
import { useState } from 'react';
import {
  BUILDING_DEFS, RECIPES, SKILL_ICON, TIERS, TOOL_NAMES, actions, buildDurationMs, canAfford, effLevel, fmtDelta,
  isBuilding, isUnlocked, levelFromXp, maxCrafts, maxLevel, mentorMultiplier, pendingProduction, toolBonus, toolCost,
  upgradeCost, xpForLevel, craftResult, PERKS, PERK_DEFS, upgradeToolCost, swingCooldownMs, moveCooldownMs, type BuildingId, type RunResult, type Skill,
} from '../../shared/game.ts';
import * as api from './api.ts';
import type { Ctx } from './App.tsx';
import { fmtDur } from './TownMap.tsx';
import { MineGame } from './minigames/MineGame.tsx';
import { FarmView } from './minigames/FarmView.tsx';
import { Smelting } from './minigames/Smelting.tsx';
import { Grinding } from './minigames/Grinding.tsx';
import { Smithing } from './minigames/Smithing.tsx';
import { Cooking } from './minigames/Cooking.tsx';

interface Props { ctx: Ctx; id: BuildingId; onClose: () => void; setFullscreen: (f: boolean) => void }

export function BuildingPanel({ ctx, id, onClose, setFullscreen }: Props) {
  const { town, me, now, act } = ctx;
  const def = BUILDING_DEFS[id];
  const b = town.buildings[id];
  const lvl = effLevel(b, now);
  const building = isBuilding(b, now);
  const unlocked = isUnlocked(town, id, now);
  const skill = def.skill;
  const [mentorId, setMentorId] = useState('');
  const [playing, setPlaying] = useState<number | null>(null); // tier

  const startPlay = (tier: number) => { setPlaying(tier); setFullscreen(true); };
  const endPlay = () => { setPlaying(null); setFullscreen(false); };

  const mentor = town.players.find((p) => p.id === mentorId && p.id !== me.id);
  const mentorMult = (s: Skill) => (mentor ? mentorMultiplier(levelFromXp(mentor.xp[s]), levelFromXp(me.xp[s])) : 1);

  const finishRun = (s: Skill, r: RunResult) => {
    endPlay();
    if (r.xp <= 0 && !Object.keys(r.gain).length) return;
    const mm = mentorMult(s);
    act(
      (t) => actions.applyRun(t, me.id, s, r, mm),
      (before) => api.applyRun(before, before.players.find((p) => p.id === me.id)!, s, r, mm),
      `${fmtDelta(r.gain, '+')} · +${Math.floor(r.xp * mm)} xp${mm > 1 ? ` (mentor ×${mm})` : ''}`,
    );
  };

  if (skill && playing !== null) {
    const tool = me.tools[skill];
    const tier = playing;
    const craft = (successes: number) => finishRun(skill, craftResult(skill, tier, successes, tool));
    const max = RECIPES[skill] ? maxCrafts(town.resources, RECIPES[skill]!) : 0;
    return (
      <div className="game-screen">
        <div className="row"><h2>{SKILL_ICON[skill]} {skill} — {TIERS[tier].name}</h2></div>
        {skill === 'mining' && <MineGame tier={tier} pick={tool} swing={me.tools.swing} stride={me.tools.stride} level={levelFromXp(me.xp.mining)} onDone={(r) => finishRun('mining', r)} />}
        {skill === 'smelting' && <Smelting tier={tier} max={max} onDone={craft} />}
        {skill === 'grinding' && <Grinding tier={tier} max={max} onDone={craft} />}
        {skill === 'blacksmithing' && <Smithing tier={tier} max={max} onDone={craft} />}
        {skill === 'cooking' && <Cooking tier={tier} max={max} onDone={craft} />}
      </div>
    );
  }

  const cost = upgradeCost(id, b.level);
  const capped = b.level >= maxLevel(town, id, now);
  const pending = pendingProduction(b, id, now);
  const others = town.players.filter((p) => p.id !== me.id);

  const upgrade = () => act(
    (t) => actions.startUpgrade(t, id, Date.now()),
    (before) => api.startUpgrade(before, me, id, Date.now()),
    '🏗️ Construction started',
  );
  const collect = () => act(
    (t) => actions.collect(t, Date.now()).town,
    (before) => api.collect(before, me, Date.now()),
    `Collected ${fmtDelta(pending, '+')}`,
  );

  return (
    <div className="panel">
      <div className="row">
        <button className="secondary" onClick={onClose}>← Town</button>
        <h2>{def.name} <small>{lvl > 0 ? `level ${lvl}` : 'not built'}</small></h2>
        <span />
      </div>
      <p className="muted">{def.blurb}</p>

      <div className="card">
        {building ? (
          <>
            <h3>🏗️ {b.level === 1 ? 'Under construction' : `Upgrading to level ${b.level}`}</h3>
            <div className="xpbar"><div style={{ width: `${100 * (1 - (b.readyAt - now) / buildDurationMs(id, b.level - 1))}%` }} /></div>
            <p>{fmtDur(b.readyAt - now)} left</p>
          </>
        ) : !unlocked ? (
          <h3>🔒 Needs Town Hall level {def.requires}</h3>
        ) : capped ? (
          <p className="muted">{id === 'townhall' ? 'Max level reached.' : `Upgrade the Town Hall to go past level ${b.level}.`}</p>
        ) : (
          <>
            <h3>{b.level === 0 ? 'Build' : `Upgrade to level ${b.level + 1}`}</h3>
            <p>Cost: {fmtDelta(cost)} · Time: {fmtDur(buildDurationMs(id, b.level))}</p>
            <button disabled={!canAfford(town.resources, cost)} onClick={upgrade}>
              {b.level === 0 ? 'Start building' : 'Start upgrade'}
            </button>
          </>
        )}
      </div>

      {id === 'townhall' && (
        <div className="card">
          <h3>Unlocks</h3>
          {Object.entries(BUILDING_DEFS).filter(([, d]) => d.requires > 1).map(([k, d]) => (
            <p key={k}>{lvl >= d.requires ? '✅' : '🔒'} {d.name} — Town Hall {d.requires}</p>
          ))}
        </div>
      )}

      {id === 'mine' && lvl > 0 && (
        <div className="card">
          <h3>⛏️ Miners at work</h3>
          <p>Stored: {fmtDelta(pending) || 'nothing yet'}</p>
          <button disabled={!Object.keys(pending).length} onClick={collect}>Collect</button>
        </div>
      )}

      {skill && lvl > 0 && (() => {
        const xp = me.xp[skill];
        const sl = levelFromXp(xp);
        const pct = ((xp - xpForLevel(sl)) / (xpForLevel(sl + 1) - xpForLevel(sl))) * 100;
        const tool = me.tools[skill];
        const tCost = toolCost(tool);
        const mm = mentorMult(skill);
        return (
          <>
            <div className="card">
              <div className="row">
                <h3>{SKILL_ICON[skill]} Your {skill} — level {sl}</h3>
                {others.length > 0 && (
                  <label>Mentor:{' '}
                    <select value={mentorId} onChange={(e) => setMentorId(e.target.value)}>
                      <option value="">none</option>
                      {others.map((p) => <option key={p.id} value={p.id}>{p.name} (lv {levelFromXp(p.xp[skill])})</option>)}
                    </select>
                  </label>
                )}
              </div>
              <div className="xpbar"><div style={{ width: `${pct}%` }} /></div>
              {mm > 1 && <p className="good">Mentor bonus: +{(mm - 1) * 100}% xp</p>}
              {skill !== 'farming' && (
                <div className="tiers">
                  {TIERS.map((t, i) => (
                    <button key={t.name} disabled={sl < t.minLevel} onClick={() => startPlay(i)}>
                      {sl < t.minLevel ? `🔒 ${t.name} (lv ${t.minLevel})` : `▶ ${t.name} ×${t.rewardMult}`}
                    </button>
                  ))}
                </div>
              )}
              {RECIPES[skill] && (
                <p className="muted">Recipe: {fmtDelta(RECIPES[skill]!.input)} → {fmtDelta(RECIPES[skill]!.output)} · you can make {maxCrafts(town.resources, RECIPES[skill]!)}</p>
              )}
              <button className="secondary" disabled={!canAfford(town.resources, tCost)}
                onClick={() => act(
                  (t) => actions.upgradeTool(t, me.id, skill),
                  (before) => api.upgradeTool(before, before.players.find((p) => p.id === me.id)!, skill, tCost),
                  `${TOOL_NAMES[skill]} upgraded!`,
                )}>
                {TOOL_NAMES[skill]} lv {tool} (×{toolBonus(tool).toFixed(1)}) → upgrade {fmtDelta(tCost)}
              </button>
            </div>
            {PERKS.filter((k) => PERK_DEFS[k].skill === skill).length > 0 && (
              <div className="card">
                <h3>Upgrades</h3>
                {PERKS.filter((k) => PERK_DEFS[k].skill === skill).map((k) => {
                  const d = PERK_DEFS[k];
                  const lv = me.tools[k];
                  const c = upgradeToolCost(k, lv);
                  const ms = k === 'swing' ? swingCooldownMs : moveCooldownMs;
                  return (
                    <button key={k} className="secondary" disabled={!canAfford(town.resources, c)} title={d.blurb}
                      onClick={() => act(
                        (t) => actions.upgradeTool(t, me.id, k),
                        (before) => api.upgradeTool(before, before.players.find((p) => p.id === me.id)!, k, c),
                        `${d.name} upgraded!`,
                      )}>
                      {d.icon} {d.name} lv {lv} ({ms(lv)}ms → {ms(lv + 1)}ms) · {fmtDelta(c)}
                    </button>
                  );
                })}
              </div>
            )}
            {skill === 'farming' && <FarmView ctx={ctx} />}
          </>
        );
      })()}
    </div>
  );
}
