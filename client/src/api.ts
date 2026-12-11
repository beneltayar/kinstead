import type { Town } from '../../shared/game.ts';

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? res.statusText);
  return data;
}

export interface Session { code: string; playerId: string }

export const api = {
  create: (townName: string, playerName: string) => call<Session>('POST', '/towns', { townName, playerName }),
  join: (code: string, playerName: string) => call<Session>('POST', `/towns/${code}/join`, { playerName }),
  get: (code: string) => call<{ town: Town; now: number }>('GET', `/towns/${code}`),
  collect: (s: Session) => call<{ town: Town }>('POST', `/towns/${s.code}/collect`, { playerId: s.playerId }),
  play: (s: Session, skill: string, tier: number, score: number, mentorId?: string) =>
    call<{ town: Town; gained: Record<string, number>; xp: number; mentorMult: number }>(
      'POST', `/towns/${s.code}/minigame`, { playerId: s.playerId, skill, tier, score, mentorId }),
  upgradeBuilding: (s: Session, building: string) =>
    call<{ town: Town }>('POST', `/towns/${s.code}/upgrade-building`, { playerId: s.playerId, building }),
  upgradeTool: (s: Session, skill: string) =>
    call<{ town: Town }>('POST', `/towns/${s.code}/upgrade-tool`, { playerId: s.playerId, skill }),
};

const KEY = 'hearthvale.session';
export const loadSession = (): Session | null => JSON.parse(localStorage.getItem(KEY) ?? 'null');
export const saveSession = (s: Session | null) =>
  s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY);
