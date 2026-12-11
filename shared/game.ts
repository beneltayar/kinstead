// Shared game rules — used by both server (authoritative) and client (display).

export const SKILLS = ['mining', 'farming', 'blacksmithing'] as const;
export type Skill = (typeof SKILLS)[number];

export const RESOURCES = ['ore', 'crops', 'iron'] as const;
export type Resource = (typeof RESOURCES)[number];
export type Resources = Record<Resource, number>;

export const BUILDINGS = ['mine', 'farm', 'forge', 'townhall'] as const;
export type BuildingId = (typeof BUILDINGS)[number];

export interface Building {
  level: number;
  lastCollected: number; // ms timestamp
}

export interface Player {
  id: string;
  name: string;
  xp: Record<Skill, number>;
  tools: Record<Skill, number>; // mini-game upgrade level
}

export interface FeedEntry {
  t: number;
  text: string;
}

export interface Town {
  code: string;
  name: string;
  createdAt: number;
  resources: Resources;
  buildings: Record<BuildingId, Building>;
  players: Player[];
  feed: FeedEntry[];
}

// ---------- Levels ----------

/** Level n requires 50 * (n-1)^2 total xp. */
export function levelFromXp(xp: number): number {
  return Math.floor(Math.sqrt(xp / 50)) + 1;
}
export function xpForLevel(level: number): number {
  return 50 * (level - 1) ** 2;
}

// ---------- Mini-game difficulty tiers ----------

export interface Tier {
  name: string;
  minLevel: number;
  rewardMult: number;
  xpMult: number;
}
export const TIERS: Tier[] = [
  { name: 'Novice', minLevel: 1, rewardMult: 1, xpMult: 1 },
  { name: 'Adept', minLevel: 5, rewardMult: 1.8, xpMult: 1.5 },
  { name: 'Expert', minLevel: 10, rewardMult: 3, xpMult: 2.2 },
  { name: 'Master', minLevel: 20, rewardMult: 5, xpMult: 3 },
];

/** Max score a single run can report (anti-silliness cap, per tier). */
export const MAX_SCORE = 60;

// ---------- Tools (mini-game upgrades) ----------

export const TOOL_NAMES: Record<Skill, string> = {
  mining: 'Pickaxe',
  farming: 'Hoe',
  blacksmithing: 'Hammer',
};
export function toolBonus(toolLevel: number): number {
  return 1 + 0.2 * toolLevel; // +20% yield per tool level
}
export function toolCost(toolLevel: number): Partial<Resources> {
  const m = Math.round(20 * 1.7 ** toolLevel);
  return { iron: m, ore: m };
}

// ---------- Mentoring ----------

/** Mentee xp multiplier from level gap. Same level (or lower mentor) = no bonus. */
export function mentorMultiplier(mentorLevel: number, menteeLevel: number): number {
  const gap = mentorLevel - menteeLevel;
  if (gap <= 0) return 1;
  if (gap < 5) return 2; // +100%
  if (gap < 10) return 3; // +200%
  return 4; // +300%
}

// ---------- Buildings / idle production ----------

export interface BuildingDef {
  name: string;
  emoji: string;
  produces?: Resource;
  perHourPerLevel: number;
  baseCost: Partial<Resources>;
}
export const BUILDING_DEFS: Record<BuildingId, BuildingDef> = {
  mine: { name: 'Mine', emoji: '⛏️', produces: 'ore', perHourPerLevel: 12, baseCost: { ore: 30, crops: 20 } },
  farm: { name: 'Farm', emoji: '🌾', produces: 'crops', perHourPerLevel: 12, baseCost: { ore: 20, crops: 30 } },
  forge: { name: 'Forge', emoji: '🔥', produces: 'iron', perHourPerLevel: 4, baseCost: { ore: 60, crops: 30 } },
  townhall: { name: 'Town Hall', emoji: '🏛️', perHourPerLevel: 0, baseCost: { ore: 80, crops: 80, iron: 30 } },
};

/** Storage cap: buildings stop producing after this long uncollected. */
export const STORAGE_HOURS = 8;

export function upgradeCost(id: BuildingId, currentLevel: number): Partial<Resources> {
  const def = BUILDING_DEFS[id];
  const m = 1.6 ** currentLevel;
  const out: Partial<Resources> = {};
  for (const [r, v] of Object.entries(def.baseCost)) out[r as Resource] = Math.round(v! * m);
  return out;
}

/** Non-townhall buildings can't exceed townhall level + 1. */
export function maxBuildingLevel(town: Town, id: BuildingId): number {
  return id === 'townhall' ? Infinity : town.buildings.townhall.level + 1;
}

export function pendingProduction(b: Building, id: BuildingId, now: number): number {
  const def = BUILDING_DEFS[id];
  if (!def.produces || b.level <= 0) return 0;
  // Clamp at 0: the UI clock can lag a just-collected timestamp by up to a second.
  const hours = Math.max(0, Math.min((now - b.lastCollected) / 3_600_000, STORAGE_HOURS));
  return Math.floor(hours * def.perHourPerLevel * b.level);
}

// ---------- Mini-game rewards ----------

export function miniGameReward(
  skill: Skill,
  tierIdx: number,
  score: number,
  toolLevel: number,
): { resources: Partial<Resources>; cost: Partial<Resources>; xp: number } {
  const tier = TIERS[tierIdx];
  const s = Math.max(0, Math.min(MAX_SCORE, Math.floor(score)));
  const amount = Math.floor(s * tier.rewardMult * toolBonus(toolLevel));
  const xp = Math.floor(s * 2 * tier.xpMult);
  switch (skill) {
    case 'mining':
      return { resources: { ore: amount }, cost: {}, xp };
    case 'farming':
      return { resources: { crops: amount }, cost: {}, xp };
    case 'blacksmithing':
      // Each good strike turns 2 ore into iron.
      return { resources: { iron: amount }, cost: { ore: s * 2 }, xp };
  }
}

export function canAfford(have: Resources, cost: Partial<Resources>): boolean {
  return Object.entries(cost).every(([r, v]) => have[r as Resource] >= (v ?? 0));
}

export function newTown(code: string, name: string, now: number): Town {
  return {
    code,
    name,
    createdAt: now,
    resources: { ore: 0, crops: 0, iron: 0 },
    buildings: {
      mine: { level: 1, lastCollected: now },
      farm: { level: 1, lastCollected: now },
      forge: { level: 0, lastCollected: now },
      townhall: { level: 1, lastCollected: now },
    },
    players: [],
    feed: [],
  };
}

export function newPlayer(id: string, name: string): Player {
  return {
    id,
    name,
    xp: { mining: 0, farming: 0, blacksmithing: 0 },
    tools: { mining: 0, farming: 0, blacksmithing: 0 },
  };
}
