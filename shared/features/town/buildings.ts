// Buildings: levels, construction timers, unlocks, idle production.
import { addDelta, sumDelta, type Delta, type Resource } from '../../core/resources.ts';
import type { Skill } from '../../core/skills.ts';
import { clone, pay, type Town } from '../../core/town.ts';

export const BUILDINGS = ['townhall', 'mine', 'farm', 'smelter', 'mill', 'market', 'forge', 'kitchen'] as const;
export type BuildingId = (typeof BUILDINGS)[number];

export interface BuildingDef {
  name: string;
  skill?: Skill;
  /** Town Hall level needed to build it. */
  requires: number;
  baseCost: Delta;
  color: string;
  blurb: string;
}
export const BUILDING_DEFS: Record<BuildingId, BuildingDef> = {
  townhall: { name: 'Town Hall', requires: 0, baseCost: { stone: 52, ore: 32, wheat: 40 }, color: '#c98b5a', blurb: 'Upgrade it to unlock new buildings.' },
  mine: { name: 'Mine', skill: 'mining', requires: 1, baseCost: { stone: 30, wheat: 15 }, color: '#8d8a87', blurb: 'Dig for stone, ore and gems. Miners also dig while you are away.' },
  farm: { name: 'Farm', skill: 'farming', requires: 1, baseCost: { stone: 20, wheat: 25 }, color: '#d9b44a', blurb: 'One shared field. Till, plant, wait, harvest.' },
  smelter: { name: 'Smelter', skill: 'smelting', requires: 2, baseCost: { stone: 60, ore: 30 }, color: '#b5523b', blurb: 'Smelt ore into metal bars.' },
  mill: { name: 'Mill', skill: 'grinding', requires: 2, baseCost: { stone: 40, wheat: 50 }, color: '#e6d3a3', blurb: 'Grind wheat into flour.' },
  market: { name: 'Market', requires: 2, baseCost: { stone: 50, wheat: 40, ore: 20 }, color: '#c7a24a', blurb: 'Sell goods for town coins; buy seeds (🪙) and supplies (💰 wages).' },
  forge: { name: 'Forge', skill: 'blacksmithing', requires: 3, baseCost: { stone: 80, bars: 25 }, color: '#5a5f6b', blurb: 'Hammer bars into gear.' },
  kitchen: { name: 'Kitchen', skill: 'cooking', requires: 3, baseCost: { stone: 50, flour: 25, wheat: 30 }, color: '#d98a6c', blurb: 'Cook flour and wheat into meals.' },
};
export const SKILL_BUILDING = Object.fromEntries(
  BUILDINGS.filter((b) => BUILDING_DEFS[b].skill).map((b) => [BUILDING_DEFS[b].skill, b]),
) as Record<Skill, BuildingId>;

export const TOWNHALL_MAX = 5;
/** Built at level 1 in a new town. */
export const STARTING_BUILDINGS: BuildingId[] = ['townhall', 'mine', 'farm'];

/** Town Hall cost multiplier by current level — the main pacing knob (tune with `npm run sim`). */
export const TOWNHALL_COST_MULT = [1, 4.3, 22, 130, 640];

export function upgradeCost(id: BuildingId, currentLevel: number): Delta {
  // The Town Hall gates everything, so it climbs steeper than other buildings.
  const m = id === 'townhall' ? TOWNHALL_COST_MULT[currentLevel] ?? Infinity : 2.7 ** currentLevel;
  const out: Delta = {};
  for (const [r, v] of Object.entries(BUILDING_DEFS[id].baseCost)) out[r as Resource] = Math.round(v! * m);
  // Town coins (from the Market) for upgrades past level 1: the shared currency's big sink.
  if (currentLevel >= 2 && id !== 'market') out.coins = Math.round(100 * 2.7 ** (currentLevel - 2));
  // Later levels need refined goods, so the whole chain matters.
  // (a real share of the cost: every skill should move the town forward, not just mining)
  if (currentLevel >= 2) out.bars = (out.bars ?? 0) + Math.round(40 * 3.5 ** (currentLevel - 2));
  if (currentLevel >= 2) out.flour = (out.flour ?? 0) + Math.round(30 * 3.5 ** (currentLevel - 2));
  if (currentLevel >= 3) out.gear = (out.gear ?? 0) + Math.round(30 * 3.5 ** (currentLevel - 3));
  if (currentLevel >= 3) out.meals = (out.meals ?? 0) + Math.round(30 * 3.5 ** (currentLevel - 3));
  return out;
}

/** Real time to go from currentLevel to currentLevel+1. */
export function buildDurationMs(id: BuildingId, currentLevel: number): number {
  const minutes = 5 * 3 ** currentLevel; // 5m, 15m, 45m, 2.25h, 6.75h…
  return minutes * 60_000 * (id === 'townhall' ? 3 : 1);
}

export interface Building {
  level: number; // target level (includes one under construction)
  readyAt: number; // ms; construction done when now >= readyAt
  lastCollected: number; // ms
  rev?: number; // storage revision (compare-and-set)
}

export const isBuilding = (b: Building, now: number) => now < b.readyAt;
export const effLevel = (b: Building, now: number) => (isBuilding(b, now) ? b.level - 1 : b.level);

export function isUnlocked(town: Town, id: BuildingId, now: number) {
  return effLevel(town.buildings.townhall, now) >= BUILDING_DEFS[id].requires;
}
export function maxLevel(town: Town, id: BuildingId, now: number) {
  return id === 'townhall' ? TOWNHALL_MAX : effLevel(town.buildings.townhall, now) + 1;
}

// ---------- Idle production (mine only for now) ----------

export const STORAGE_HOURS = 8;
export const IDLE_RATES: Partial<Record<BuildingId, Delta>> = { mine: { stone: 10, ore: 4 } }; // per hour per level

export function pendingProduction(b: Building, id: BuildingId, now: number): Delta {
  const rates = IDLE_RATES[id];
  const lvl = effLevel(b, now);
  if (!rates || lvl <= 0) return {};
  // A brand-new building only produces once construction finishes.
  const from = b.level === 1 ? Math.max(b.lastCollected, b.readyAt) : b.lastCollected;
  const hours = Math.max(0, Math.min((now - from) / 3_600_000, STORAGE_HOURS));
  const out: Delta = {};
  for (const [r, v] of Object.entries(rates)) {
    const amt = Math.floor(hours * v! * lvl);
    if (amt > 0) out[r as Resource] = amt;
  }
  return out;
}

export const buildingActions = {
  collect(town: Town, now: number): { town: Town; got: Delta } {
    const t = clone(town);
    let got: Delta = {};
    for (const id of BUILDINGS) {
      const p = pendingProduction(t.buildings[id], id, now);
      if (!Object.keys(p).length) continue;
      got = sumDelta(got, p);
      t.buildings[id].lastCollected = now;
    }
    addDelta(t.resources, got);
    return { town: t, got };
  },

  startUpgrade(town: Town, id: BuildingId, now: number): Town {
    const t = clone(town);
    const b = t.buildings[id];
    if (isBuilding(b, now)) throw new Error('Already under construction');
    if (!isUnlocked(t, id, now)) throw new Error(`Needs Town Hall level ${BUILDING_DEFS[id].requires}`);
    if (b.level >= maxLevel(t, id, now)) throw new Error(id === 'townhall' ? 'Max level' : 'Upgrade the Town Hall first');
    pay(t, upgradeCost(id, b.level));
    addDelta(t.resources, pendingProduction(b, id, now)); // bank idle output at old rate
    b.lastCollected = now;
    b.readyAt = now + buildDurationMs(id, b.level);
    b.level++;
    return t;
  },
};
