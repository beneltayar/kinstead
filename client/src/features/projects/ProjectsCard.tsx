import { useState } from 'react';
// Town projects: big shared goals. Chip in from the town's stock or your bag; finished projects
// give everyone a permanent bonus and appear on the map.
import {
  PROJECTS, PROJECT_IDS, actions, effLevel, inv, isDone, isResource, item, needIcon, projectOf, projectProgress,
} from '../../../../shared/game.ts';
import type { Ctx } from '../../App.tsx';
import { Card, ProgressBar } from '../../ui/kit.tsx';

export function ProjectsCard({ ctx }: { ctx: Ctx }) {
  const { town, me, now, act } = ctx;
  const th = effLevel(town.buildings.townhall, now);
  const bag = inv(me).bag;
  const shown = PROJECT_IDS.filter((id) => th >= PROJECTS[id].townhall);
  const [open, setOpen] = useState(shown.find((id) => !isDone(town, id))); // one project open at a time
  const name = (id: string) => town.players.find((p) => p.id === id)?.name ?? '?';
  return (
    <Card title="🏗️ Town projects" sub="big goals for everyone — each one finished helps the whole town forever">
      {shown.map((id) => {
        const d = PROJECTS[id];
        const p = projectOf(town, id);
        const top = Object.entries(p.by).sort((a, b) => b[1] - a[1]).map(([pid, pts]) => `${name(pid)} ${Math.round(pts / Object.keys(d.needs).length)}%`).join(' · ');
        return (
          <div key={id} className={`project ${isDone(town, id) ? 'done' : ''}`}>
            <div className="perk-head" onClick={() => setOpen(open === id ? undefined : id)} style={{ cursor: 'pointer' }}>
              <span>{d.icon} <b>{d.name}</b> {open !== id && !isDone(town, id) && <small className="muted">▾</small>}</span>
              <span className="badge">{isDone(town, id) ? '✅ Built' : `${Math.round(projectProgress(town, id) * 100)}%`}</span>
            </div>
            {!isDone(town, id) && <ProgressBar pct={projectProgress(town, id) * 100} />}
            {(open === id || isDone(town, id)) && <small className="good">🎁 {d.reward}</small>}
            {open === id && !isDone(town, id) && (
              <>
                <div className="needs">
                  {Object.entries(d.needs).map(([k, n]) => {
                    const given = p.given[k] ?? 0, left = n - given;
                    const have = isResource(k) ? town.resources[k] : bag[k] ?? 0;
                    const chunk = isResource(k) ? Math.max(1, Math.ceil(n / 10)) : n; // items: give all you have in one tap
                    const give = Math.min(left, have, chunk);
                    return (
                      <div key={k} className="need">
                        <span>{needIcon(k)} {given}/{n}{!isResource(k) && <small> ({item(k).name.toLowerCase()} from your bag)</small>}</span>
                        {left > 0 && (
                          <button className="small" disabled={give <= 0}
                            onClick={() => act((t) => actions.contribute(t, me.id, id, k, give, Date.now()), `Gave ${give}${needIcon(k)} to the ${d.name}`,
                              given + give >= n && Object.entries(d.needs).every(([k2, n2]) => k2 === k || (p.given[k2] ?? 0) >= n2) ? `🎉 ${me.name} finished the ${d.name}! ${d.reward}` : undefined)}>
                            Give {give > 0 ? give : chunk}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
            {open === id && top && <small className="muted">Built by: {top}</small>}
          </div>
        );
      })}
      {[...new Set(PROJECT_IDS.map((id) => PROJECTS[id].townhall))].filter((lvl) => lvl > th).map((lvl) => (
        <p key={lvl} className="muted">🔒 Town Hall {lvl}: {PROJECT_IDS.filter((id) => PROJECTS[id].townhall === lvl).map((id) => `${PROJECTS[id].icon} ${PROJECTS[id].name}`).join(' · ')}</p>
      ))}
    </Card>
  );
}
