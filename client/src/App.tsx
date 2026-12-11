import { useCallback, useEffect, useRef, useState } from 'react';
import type { Session as AuthSession } from '@supabase/supabase-js';
import {
  BUILDINGS, BUILDING_DEFS, RESOURCES, SKILLS, TIERS, TOOL_NAMES, STORAGE_HOURS,
  canAfford, levelFromXp, maxBuildingLevel, mentorMultiplier, pendingProduction,
  miniGameReward, toolBonus, toolCost, upgradeCost, xpForLevel,
  type Resources, type Skill, type Town,
} from '../../shared/game.ts';
import * as api from './api.ts';
import { Mining } from './minigames/Mining.tsx';
import { Farming } from './minigames/Farming.tsx';
import { Smithing } from './minigames/Smithing.tsx';

const RES_ICON = { ore: '🪨', crops: '🌽', iron: '⚙️' } as const;
const SKILL_ICON: Record<Skill, string> = { mining: '⛏️', farming: '🌾', blacksmithing: '🔨' };

const fmtCost = (c: Partial<Resources>) =>
  Object.entries(c).map(([r, v]) => `${v}${RES_ICON[r as keyof typeof RES_ICON]}`).join(' ');

export function App() {
  const [auth, setAuth] = useState<AuthSession | null | undefined>(undefined);
  const [code, setCode] = useState<string | null>(api.loadTownCode);

  useEffect(() => {
    if (!api.CONFIGURED) return;
    api.getAuthSession().then(setAuth);
    const sub = api.onAuth(setAuth);
    return () => sub.unsubscribe();
  }, []);

  if (!api.CONFIGURED) return <div className="lobby">Supabase isn't configured (see client/.env.example).</div>;
  if (auth === undefined) return <div className="lobby">Loading…</div>;
  if (!auth) {
    return (
      <div className="lobby">
        <h1>🏡 Kinstead</h1>
        <p>A cozy town you build together.</p>
        <button onClick={() => api.signIn()}>Sign in with Google</button>
      </div>
    );
  }
  const enter = (c: string | null) => { api.saveTownCode(c); setCode(c); };
  if (!code) return <Lobby auth={auth} onEnter={enter} />;
  return <TownView code={code} userId={auth.user.id} onLeave={() => enter(null)} />;
}

function Lobby({ auth, onEnter }: { auth: AuthSession; onEnter: (code: string) => void }) {
  const [name, setName] = useState(() => api.displayName(auth));
  const [townName, setTownName] = useState('');
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [towns, setTowns] = useState<{ code: string; name: string }[]>([]);
  const run = (p: Promise<string>) => p.then(onEnter).catch((e) => setErr(e.message));

  useEffect(() => { api.myTowns().then(setTowns).catch((e) => setErr(e.message)); }, []);

  return (
    <div className="lobby">
      <h1>🏡 Kinstead</h1>
      {towns.length > 0 && (
        <div className="card">
          <h3>Your towns</h3>
          {towns.map((t) => <button key={t.code} onClick={() => onEnter(t.code)}>{t.name}</button>)}
        </div>
      )}
      <input placeholder="Your name in town" value={name} onChange={(e) => setName(e.target.value)} />
      <div className="card">
        <h3>Found a new town</h3>
        <input placeholder="Town name" value={townName} onChange={(e) => setTownName(e.target.value)} />
        <button disabled={!name || !townName} onClick={() => run(api.createTown(townName, name))}>Create</button>
      </div>
      <div className="card">
        <h3>Join a town</h3>
        <input placeholder="Town code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase().trim())} />
        <button disabled={!name || !code} onClick={() => run(api.joinTown(code, name))}>Join</button>
      </div>
      {err && <p className="err">{err}</p>}
      <button className="link" onClick={() => api.signOut()}>Sign out</button>
    </div>
  );
}

interface Playing { skill: Skill; tier: number; mentorId?: string }

function TownView({ code, userId, onLeave }: { code: string; userId: string; onLeave: () => void }) {
  const [town, setTown] = useState<Town | null>(null);
  const [, setNow] = useState(Date.now());
  const [playing, setPlaying] = useState<Playing | null>(null);
  const [toast, setToast] = useState('');
  const [mentorId, setMentorId] = useState('');

  // Server calls run one at a time, in order, behind the instant local update.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const inFlight = useRef(0);

  const refresh = useCallback(() => {
    if (inFlight.current > 0) return; // don't overwrite optimistic state mid-sync; we refresh after
    api.getTown(code).then((t) => { if (inFlight.current === 0) setTown(t); }).catch(() => onLeave());
  }, [code, onLeave]);

  useEffect(() => {
    refresh();
    const unwatch = api.watchTown(code, refresh);
    const poll = setInterval(refresh, 60_000); // fallback if realtime drops
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const onFocus = () => refresh();
    window.addEventListener('focus', onFocus);
    return () => { unwatch(); clearInterval(poll); clearInterval(tick); window.removeEventListener('focus', onFocus); };
  }, [code, refresh]);

  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(''), 3000); };

  /** Apply `localFn` to the screen now; send `serverFn` (given the pre-action state) in the background. */
  const act = (localFn: (t: Town) => Town, serverFn: (t: Town) => Promise<unknown>, msg?: string) => {
    if (!town) return;
    let next: Town;
    try { next = localFn(town); } catch (e) { flash(`⚠️ ${(e as Error).message}`); return; }
    const before = town;
    setTown(next);
    if (msg) flash(msg);
    inFlight.current++;
    queue.current = queue.current
      .then(() => serverFn(before))
      .catch((e) => flash(`⚠️ ${e.message} — resyncing`))
      .finally(() => { inFlight.current--; refresh(); });
  };

  if (!town) return <div className="lobby">Loading…</div>;
  const me = town.players.find((p) => p.id === userId);
  if (!me) return <div className="lobby">You're not in this town. <button onClick={onLeave}>Back</button></div>;
  const serverNow = Date.now(); // real time; the 1s tick only triggers re-renders

  const finishGame = (score: number) => {
    const p = playing!;
    setPlaying(null);
    if (score <= 0) return;
    const r = miniGameReward(p.skill, p.tier, score, me.tools[p.skill]);
    const g = Object.entries(r.resources).map(([k, v]) => `+${v}${RES_ICON[k as keyof typeof RES_ICON]}`).join(' ');
    act(
      (t) => api.local.playMiniGame(t, me.id, p.skill, p.tier, score, p.mentorId),
      (t) => api.playMiniGame(t, t.players.find((x) => x.id === me.id)!, p.skill, p.tier, score, p.mentorId),
      `${g} · +xp`,
    );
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
          <button disabled={totalPending <= 0} onClick={() => act((t) => api.local.collect(t), (t) => api.collect(t, me), 'Collected!')}>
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
                <button disabled={capped || !canAfford(town.resources, cost)} onClick={() => act((t) => api.local.upgradeBuilding(t, id), (t) => api.upgradeBuilding(t, me, id))}>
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
                <button className="secondary" disabled={!canAfford(town.resources, tCost)} onClick={() => act((t) => api.local.upgradeTool(t, me.id, s), (t) => api.upgradeTool(t, t.players.find((x) => x.id === me.id)!, s))}>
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
