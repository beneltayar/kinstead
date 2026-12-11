import { useCallback, useEffect, useRef, useState } from 'react';
import type { Session as AuthSession } from '@supabase/supabase-js';
import { RESOURCES, RES_ICON, type BuildingId, type Player, type Town, inv, fieldCounts, withBumpedRevs, BUILDINGS, fmtDelta, pendingProduction, sumDelta } from '../../shared/game.ts';
import * as api from './api.ts';
import { Card } from './ui/kit.tsx';
import { BagPanel } from './features/items/BagPanel.tsx';
import { TownMap } from './TownMap.tsx';
import { BuildingPanel } from './BuildingPanel.tsx';

export function App() {
  const [auth, setAuth] = useState<AuthSession | null | undefined>(undefined);
  const [code, setCode] = useState<string | null>(api.loadTownCode);

  useEffect(() => {
    if (!api.CONFIGURED || api.DEMO) return;
    api.getAuthSession().then(setAuth);
    const sub = api.onAuth(setAuth);
    return () => sub.unsubscribe();
  }, []);

  if (api.DEMO) return <TownView code="DEMO" userId="me" onLeave={() => {}} />;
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
        <Card title="Your towns">
          {towns.map((t) => <button key={t.code} onClick={() => onEnter(t.code)}>{t.name}</button>)}
        </Card>
      )}
      <input placeholder="Your name in town" value={name} onChange={(e) => setName(e.target.value)} />
      <Card title="Found a new town">
        <input placeholder="Town name" value={townName} onChange={(e) => setTownName(e.target.value)} />
        <button disabled={!name || !townName} onClick={() => run(api.createTown(townName, name))}>Create</button>
      </Card>
      <Card title="Join a town">
        <input placeholder="Town code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase().trim())} />
        <button disabled={!name || !code} onClick={() => run(api.joinTown(code, name))}>Join</button>
      </Card>
      {err && <p className="err">{err}</p>}
      <button className="link" onClick={() => api.signOut()}>Sign out</button>
    </div>
  );
}

/**
 * Run a pure action: show the result now, save the difference in the background (api.persist).
 * `msg` is a toast for you; `feed` is a line for the town feed.
 */
export type Act = (fn: (t: Town) => Town, msg?: string, feed?: string) => boolean;

export interface Ctx { town: Town; me: Player; now: number; act: Act; flash: (m: string) => void }

function TownView({ code, userId, onLeave }: { code: string; userId: string; onLeave: () => void }) {
  const [town, setTown] = useState<Town | null>(null);
  const townRef = useRef<Town | null>(null);
  const [, setTick] = useState(0);
  const [open, setOpen] = useState<BuildingId | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [toast, setToast] = useState('');
  const [showFeed, setShowFeed] = useState(false);
  const [showBag, setShowBag] = useState(false);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const inFlight = useRef(0);

  const show = (t: Town) => { townRef.current = t; api.setDemoTown(t); setTown(t); };

  const refresh = useCallback(() => {
    if (inFlight.current > 0) return; // don't overwrite optimistic state mid-sync; we refresh after
    api.getTown(code).then((t) => { if (inFlight.current === 0) show(t); }).catch(() => { if (navigator.onLine) onLeave(); }); // lost signal ≠ lost town
  }, [code, onLeave]);

  useEffect(() => {
    refresh();
    const unwatch = api.watchTown(code, refresh);
    const poll = setInterval(refresh, 60_000); // fallback if realtime drops
    const tick = setInterval(() => setTick((n) => n + 1), 1000); // re-render timers
    // phones suspend background tabs: refresh when the app comes back
    const onShow = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onShow);
    return () => { unwatch(); clearInterval(poll); clearInterval(tick); document.removeEventListener('visibilitychange', onShow); };
  }, [code, refresh]);

  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(''), 3000); };

  const act: Act = (fn, msg, feed) => {
    const before = townRef.current;
    if (!before) return false;
    let next: Town;
    try { next = withBumpedRevs(before, fn(before)); } catch (e) { flash(`⚠️ ${(e as Error).message}`); return false; }
    show(next);
    if (msg) flash(msg);
    inFlight.current++;
    queue.current = queue.current
      // offline (phone in a tunnel): nothing was sent, so wait for the network instead of failing
      .then(() => navigator.onLine || new Promise((ok) => { flash('📴 Offline — will save when you reconnect'); addEventListener('online', ok, { once: true }); }))
      .then(() => api.persist(before, next, userId, feed))
      .catch((e) => flash(`⚠️ ${e.message} — resyncing`))
      .finally(() => { inFlight.current--; refresh(); });
    return true;
  };

  // welcome back: what the town made while you were away (once per load)
  const greeted = useRef(false);
  useEffect(() => {
    if (!town || greeted.current) return;
    greeted.current = true;
    const made = sumDelta(...BUILDINGS.map((id) => pendingProduction(town, id, Date.now())));
    if (Object.keys(made).length) flash(`🏘️ While you were away the town made ${fmtDelta(made, '+')} — collect it at the buildings`);
  }, [town]);

  // ripe crops on the tab title and the installed app's icon badge
  useEffect(() => {
    const n = town?.players.some((p) => p.id === userId) ? fieldCounts(town, userId, Date.now()).ripe : 0;
    document.title = n ? `(${n}) Kinstead` : 'Kinstead';
    if (n) navigator.setAppBadge?.(n).catch(() => {}); else navigator.clearAppBadge?.().catch(() => {});
  });

  if (!town) return <div className="lobby">Loading…</div>;
  const me = town.players.find((p) => p.id === userId);
  if (!me) return <div className="lobby">You're not in this town. <button onClick={onLeave}>Back</button></div>;
  const ctx: Ctx = { town, me, now: Date.now(), act, flash };

  return (
    <div className="town">
      {!fullscreen && (
        <header className="topbar">
          <b>🏡 {town.name}</b>
          <div className="resources">
            {RESOURCES.filter((r) => town.resources[r] > 0 || r === 'stone' || r === 'ore' || r === 'wheat').map((r) => (
              <span key={r} title={r}>{RES_ICON[r]} {Math.floor(town.resources[r])}</span>
            ))}
          </div>
          <span className="spacer" />
          <button className="secondary small" title="Your bag and wages" onClick={() => { setOpen(null); setShowBag((b) => !b); }}>🎒 💰{inv(me).wages}</button>
          <button className="secondary small" onClick={() => setShowFeed((s) => !s)}>📜</button>
          <span className="code" title="Share this code to invite others">#{town.code}</span>
          <button className="link" onClick={onLeave}>Leave</button>
        </header>
      )}

      {showBag && !open && <BagPanel ctx={ctx} onClose={() => setShowBag(false)} />}
      {!open && !showBag && <TownMap ctx={ctx} onOpen={setOpen} />}
      {open && <BuildingPanel ctx={ctx} id={open} onClose={() => { setOpen(null); setFullscreen(false); }} setFullscreen={setFullscreen} />}

      {showFeed && !open && (
        <aside className="feed-panel">
          <h3>Townsfolk</h3>
          <ul className="list">{town.players.map((p) => <li key={p.id}>{p.name}{p.id === me.id && ' (you)'}</li>)}</ul>
          <h3>Town feed</h3>
          <ul className="list feed">
            {town.feed.map((f, i) => <li key={i}><small>{new Date(f.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small> {f.text}</li>)}
          </ul>
        </aside>
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
