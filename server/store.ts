// Minimal JSON-file persistence. Swap for a real DB later.
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import type { Town } from '../shared/game.ts';

export interface DB {
  towns: Record<string, Town>;
}

const DIR = 'data';
const FILE = `${DIR}/db.json`;

export function load(): DB {
  if (!existsSync(FILE)) return { towns: {} };
  return JSON.parse(readFileSync(FILE, 'utf8'));
}

export function save(db: DB) {
  mkdirSync(DIR, { recursive: true });
  writeFileSync(`${FILE}.tmp`, JSON.stringify(db));
  renameSync(`${FILE}.tmp`, FILE);
}
