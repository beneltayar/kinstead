// Shared entities by kind: how town state maps to generic `entities` rows (kind, key, state, rev).
// A new shared object (raid boss, market stall…) = add a kind here; no migration needed.
import { BUILDINGS, STARTING_BUILDINGS, type Building, type BuildingId } from './features/town/buildings.ts';
import { FARM_TILES, type FarmTile, type TileState } from './features/farm/defs.ts';
import type { Town } from './core/town.ts';

export interface EntityRow { kind: string; key: string; state: unknown; rev: number }

interface EntityKind {
  /** Rows this kind keeps in the town (used to diff and to create missing rows). */
  rows(t: Town): EntityRow[];
  /** Default rows for a town that doesn't have them yet. */
  defaults(): EntityRow[];
  /** Put loaded rows into the town. */
  load(t: Town, rows: EntityRow[]): void;
}

const building: EntityKind = {
  rows: (t) => BUILDINGS.map((id) => {
    const { rev, ...state } = t.buildings[id];
    return { kind: 'building', key: id, state, rev: rev ?? 0 };
  }),
  defaults: () => BUILDINGS.map((id) => ({ kind: 'building', key: id, state: { level: STARTING_BUILDINGS.includes(id) ? 1 : 0, readyAt: 0, lastCollected: 0 }, rev: 0 })),
  load: (t, rows) => {
    for (const r of rows) if ((BUILDINGS as readonly string[]).includes(r.key))
      t.buildings[r.key as BuildingId] = { ...(r.state as Omit<Building, 'rev'>), rev: r.rev };
  },
};

const farm: EntityKind = {
  rows: (t) => t.farm.map((f) => ({ kind: 'farm', key: String(f.idx), state: f.state, rev: f.rev })),
  defaults: () => Array.from({ length: FARM_TILES }, (_, i) => ({ kind: 'farm', key: String(i), state: { s: 'wild' }, rev: 0 })),
  load: (t, rows) => {
    t.farm = rows.map((r): FarmTile => ({ idx: Number(r.key), state: r.state as TileState, rev: r.rev })).sort((a, b) => a.idx - b.idx);
  },
};

const storage: EntityKind = {
  rows: (t) => [{ kind: 'storage', key: 'townhall', state: { items: t.storage?.items ?? {} }, rev: t.storage?.rev ?? 0 }],
  defaults: () => [{ kind: 'storage', key: 'townhall', state: { items: {} }, rev: 0 }],
  load: (t, rows) => {
    const r = rows[0];
    t.storage = { items: (r?.state as { items?: Record<string, number> })?.items ?? {}, rev: r?.rev ?? 0 };
  },
};

/** One row per 2-hour forage window (created by the first pick). */
const forage: EntityKind = {
  rows: (t) => Object.entries(t.forage ?? {}).map(([w, f]) => ({ kind: 'forage', key: w, state: { taken: f.taken }, rev: f.rev })),
  defaults: () => [],
  load: (t, rows) => {
    t.forage = Object.fromEntries(rows.map((r) => [r.key, { taken: (r.state as { taken: number[] }).taken ?? [], rev: r.rev }]));
  },
};

/** One row per town project (created by the first contribution). */
const project: EntityKind = {
  rows: (t) => Object.entries(t.projects ?? {}).map(([k, p]) => {
    const { rev, ...state } = p!;
    return { kind: 'project', key: k, state, rev };
  }),
  defaults: () => [],
  load: (t, rows) => {
    t.projects = Object.fromEntries(rows.map((r) => [r.key, { ...(r.state as object), rev: r.rev } as NonNullable<Town['projects']>[string]]));
  },
};

/** One row per week's raid boss (created by the first hit). */
const raid: EntityKind = {
  rows: (t) => Object.entries(t.raids ?? {}).map(([k, r]) => {
    const { rev, ...state } = r;
    return { kind: 'raid', key: k, state, rev };
  }),
  defaults: () => [],
  load: (t, rows) => {
    t.raids = Object.fromEntries(rows.map((r) => [r.key, { dmg: {}, ...(r.state as object), rev: r.rev }]));
  },
};

export const ENTITY_KINDS: Record<string, EntityKind> = { building, farm, storage, forage, project, raid };

export const entityRows = (t: Town) => Object.values(ENTITY_KINDS).flatMap((k) => k.rows(t));

/** Entities whose state changed between two towns (compared as JSON). */
export function changedEntities(before: Town, after: Town): { row: EntityRow; prevRev: number }[] {
  const prev = new Map(entityRows(before).map((r) => [`${r.kind}:${r.key}`, r]));
  return entityRows(after)
    .filter((r) => JSON.stringify(r.state) !== JSON.stringify(prev.get(`${r.kind}:${r.key}`)?.state))
    .map((r) => ({ row: r, prevRev: prev.get(`${r.kind}:${r.key}`)?.rev ?? 0 }));
}

/** The optimistic town after an action: every changed entity's rev +1, matching what persist
 *  writes — so queued writes chain. Actions never touch rev themselves. */
export function withBumpedRevs(before: Town, after: Town): Town {
  const changed = changedEntities(before, after);
  if (!changed.length) return after;
  const t = structuredClone(after);
  const bumped = new Map(changed.map(({ row, prevRev }) => [`${row.kind}:${row.key}`, prevRev + 1]));
  for (const [kind, k] of Object.entries(ENTITY_KINDS)) {
    if (!changed.some((c) => c.row.kind === kind)) continue;
    k.load(t, k.rows(after).map((r) => ({ ...r, rev: bumped.get(`${kind}:${r.key}`) ?? r.rev })));
  }
  return t;
}
