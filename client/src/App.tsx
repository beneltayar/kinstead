import { useCallback, useEffect, useState } from 'react';
import {
  BUILDINGS, BUILDING_DEFS, RESOURCES, SKILLS, TIERS, TOOL_NAMES, STORAGE_HOURS,
  canAfford, levelFromXp, maxBuildingLevel, mentorMultiplier, pendingProduction,
  toolBonus, toolCost, upgradeCost, xpForLevel,
  type Resources, type Skill, type Town,
} from '../../shared/game.ts';
import { api, loadSession, saveSession, type Session } from './api.ts';
import { Mining } from './minigames/Mining.tsx';
import { Farming } from './minigames/Farming.tsx';
import { Smithing } from './minigames/Smithing.tsx';

const RES_ICON = { ore: '🪨', crops: '🌽', iron: '⚙️' } as const;
const SKILL_ICON: Record<Skill, string> = { mining: '⛏️', farming: '🌾', blacksmithing: '🔨' };

const fmtCost = (c: Partial<Resources>) =>
  Object.entries(c).map(([r, v]) => `${v}${RES_ICON[r as keyof typeof RES_ICON]}`).join(' ');

export function App() {
  const [session, setSession] = useState<Session | null>(loadSession);
  if (!session) return <Lobby onEnter={(s) => { saveSession(s); setSession(s); }} />;
  return <TownView session={session} onLeave={() => { saveSession(null); setSession(null); }} />;
}

function Lobby({ onEnter }: { onEnter: (s: Session) => void }) {
  const [name, setName] = useState('');
  const [townName, setTownName] = useState('');
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const run = (p: Promise<Session>) => p.then(onEnter).catch((e) => setErr(e.message));

  return (
    <div className="lobby">
      <h1>🏡 Hearthvale</h1>
      <input placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} />
      <div className="card">
        <h3>Found a new town</h3>
        <input placeholder="Town name" value={townName} onChange={(e) => setTownName(e.target.value)} />
        <button disabled={!name || !townName} onClick={() => run(api.create(townName, name))}>Create</button>
      </div>
      <div className="card">
        <h3>Join a town</h3>
        <input placeholder="Town code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
        <button disabled={!name || !code} onClick={() => run(api.join(code, name))}>Join</button>
      </div>
      {err && <p className="err">{err}</p>}
    </div>
  );
}

interface Playing { skill: Skill; tier: number; mentorId?: string }

function TownView({ session, onLeave }: { session: Session; onLeave: () => void }) {
  const [town, setTown] = useState<Town | null>(null);
  const [skew, setSkew] = useState(0); // server time - client time
  const [now, setNow] = useState(Date.now());
  const [playing, setPlaying] = useState<Playing | null>(null);
  const [toast, setToast] = useState('');
  const [mentorId, setMentorId] = useState('');

  const refresh = useCallback(() => {
    api.get(session.code)
      .then(({ town, now }) => { setTown(town); setSkew(now - Date.now()); })
      .catch((e) => { if (e.message === 'Town not found') onLeave(); });
  }, [session.code, onLeave]);

  useEffect(() => {
    refresh();
    const poll = setInterval(refresh, 5000);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => { clearInterval(poll); clearInterval(tick); };
  }, [refresh]);

  const act = (p: Promise<{ town: Town }>, msg?: string) =>
    p.then((r) => { setTown(r.town); if (msg) flash(msg); }).catch((e) => flash(`⚠️ ${e.message}`));
  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(''), 3000); };

  if (!town) return <div className="lobby">Loading…</div>;
  const me = town.players.find((p) => p.id === session.playerId);
  if (!me) return <div className="lobby">You're not in this town. <button onClick={onLeave}>Back</button></div>;
  const serverNow = now + skew;

  const finishGame = (score: number) => {
    const p = playing!;
    setPlaying(null);
    if (score <= 0) return;
    api.play(session, p.skill, p.tier, score, p.mentorId)
      .then((r) => {
        setTown(r.town);
        const g = Object.entries(r.gained).map(([k, v]) => `+${v}${RES_ICON[k as keyof typeof RES_ICON]}`).join(' ');
        flash(`${g} · +${r.xp} xp${r.mentorMult > 1 ? ` (mentor x${r.mentorMult})` : ''}`);
      })
      .catch((e) => flash(`⚠️ ${e.message}`));
  };

  if (playing) {
    const props = { tier: playing.tier, onDone: finishGame };
    return (
      <div className="app">
        <h2>{SKILL_ICON[playing.skill]} {playing.skill} — {TIERS[playing.tier].name}</h2>
        {playing.skill === 'mining' && <Mining {...props} />}
        {playing.skill === 'farming' && <Farming {...props} />}
        {playing.skill === 'blacksmithing' && <Smithing {...props} ore={town.resources.ore} />}
      </div>
    );
  }

  const totalPending = BUILDINGS.reduce((n, id) => n + pendingProduction(town.buildings[id], id, serverNow), 0);
  const others = town.players.filter((p) => p.id !== me.id);

  return (
    <div className="app">
      <header>
        <h1>🏡 {town.name}</h1>
        <span className="code" title="Share this code to invite others">Code: <b>{town.code}</b></span>
        <button className="link" onClick={onLeave}>Leave</button>
      </header>

      <div className="resources">
        {RESOURCES.map((r) => <span key={r}>{RES_ICON[r]} {Math.floor(town.resources[r])} {r}</span>)}
      </div>

      <section>
        <div className="row">
          <h2>Buildings</h2>
          <button disabled={totalPending <= 0} onClick={() => act(api.collect(session), 'Collected!')}>
            Collect all ({totalPending})
          </button>
        </div>
        <div className="cards">
          {BUILDINGS.map((id) => {
            const b = town.buildings[id];
            const def = BUILDING_DEFS[id];
            const cost = upgradeCost(id, b.level);
            const capped = b.level >= maxBuildingLevel(town, id);
            const pending = pendingProduction(b, id, serverNow);
            const full = (serverNow - b.lastCollected) / 3_600_000 >= STORAGE_HOURS;
            return (
              <div key={id} className="card">
                <h3>{def.emoji} {def.name} <small>lv {b.level}</small></h3>
                {def.produces && b.level > 0 && (
                  <p>{def.perHourPerLevel * b.level}/h · stored {pending}{RES_ICON[def.produces]} {full && <b className="err">FULL</b>}</p>
                )}
                {def.produces && b.level === 0 && <p>Not built yet</p>}
                {id === 'townhall' && <p>Caps other buildings at lv {b.level + 1}</p>}
                <button disabled={capped || !canAfford(town.resources, cost)} onClick={() => act(api.upgradeBuilding(session, id))}>
                  {capped ? 'Needs Town Hall' : `${b.level ? 'Upgrade' : 'Build'} · ${fmtCost(cost)}`}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      <section>
        <div className="row">
          <h2>Your skills</h2>
          {others.length > 0 && (
            <label>Mentor:{' '}
              <select value={mentorId} onChange={(e) => setMentorId(e.target.value)}>
                <option value="">none</option>
                {others.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
          )}
        </div>
        <div className="cards">
          {SKILLS.map((s) => {
            const xp = me.xp[s];
            const lvl = levelFromXp(xp);
            const pct = ((xp - xpForLevel(lvl)) / (xpForLevel(lvl + 1) - xpForLevel(lvl))) * 100;
            const tool = me.tools[s];
            const tCost = toolCost(tool);
            const mentor = others.find((p) => p.id === mentorId);
            const mm = mentor ? mentorMultiplier(levelFromXp(mentor.xp[s]), lvl) : 1;
            return (
              <div key={s} className="card">
                <h3>{SKILL_ICON[s]} {s} <small>lv {lvl}</small></h3>
                <div className="xpbar"><div style={{ width: `${pct}%` }} /></div>
                {mm > 1 && <p className="good">Mentor bonus: +{(mm - 1) * 100}% xp</p>}
                <div className="tiers">
                  {TIERS.map((t, i) => (
                    <button key={t.name} disabled={lvl < t.minLevel} title={`x${t.rewardMult} rewards`}
                      onClick={() => setPlaying({ skill: s, tier: i, mentorId: mentor?.id })}>
                      {lvl < t.minLevel ? `🔒 ${t.name} (lv ${t.minLevel})` : `▶ ${t.name}`}
                    </button>
                  ))}
                </div>
                <button className="secondary" disabled={!canAfford(town.resources, tCost)} onClick={() => act(api.upgradeTool(session, s))}>
                  {TOOL_NAMES[s]} lv {tool} (x{toolBonus(tool).toFixed(1)}) → {fmtCost(tCost)}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      <section className="two">
        <div>
          <h2>Townsfolk</h2>
          <ul className="list">
            {town.players.map((p) => (
              <li key={p.id}>{p.name}{p.id === me.id && ' (you)'} — {SKILLS.map((s) => `${SKILL_ICON[s]}${levelFromXp(p.xp[s])}`).join(' ')}</li>
            ))}
          </ul>
        </div>
        <div>
          <h2>Town feed</h2>
          <ul className="list feed">
            {town.feed.map((f, i) => <li key={i}><small>{new Date(f.t).toLocaleTimeString()}</small> {f.text}</li>)}
          </ul>
        </div>
      </section>

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
