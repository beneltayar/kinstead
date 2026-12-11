// Shared game rules — all balance lives here. The client is authoritative (friendly game).

// ---------- Resources ----------

export const RESOURCES = ['stone', 'ore', 'gems', 'wheat', 'bars', 'flour', 'gear', 'meals'] as const;
export type Resource = (typeof RESOURCES)[number];
export type Resources = Record<Resource, number>;
export type Delta = Partial<Resources>;

export const RES_ICON: Record<Resource, string> = {
  stone: '🪨', ore: '🟠', gems: '💎', wheat: '🌾', bars: '🧱', flour: '🥣', gear: '⚙️', meals: '🍲',
};

export const emptyResources = (): Resources =>
  Object.fromEntries(RESOURCES.map((r) => [r, 0])) as Resources;

export function addDelta(res: Resources, d: Delta, sign = 1) {
  for (const [k, v] of Object.entries(d)) res[k as Resource] += sign * (v ?? 0);
}
export const negate = (d: Delta): Delta =>
  Object.fromEntries(Object.entries(d).map(([k, v]) => [k, -(v ?? 0)]));
export const sumDelta = (...ds: Delta[]): Delta => {
  const out: Delta = {};
  for (const d of ds) for (const [k, v] of Object.entries(d)) out[k as Resource] = (out[k as Resource] ?? 0) + (v ?? 0);
  return out;
};
export const canAfford = (have: Resources, cost: Delta) =>
  Object.entries(cost).every(([r, v]) => have[r as Resource] >= (v ?? 0));
export const fmtDelta = (d: Delta, sign = '') =>
  Object.entries(d).filter(([, v]) => v).map(([r, v]) => `${sign}${v}${RES_ICON[r as Resource]}`).join(' ');

// ---------- Skills ----------

export const SKILLS = ['mining', 'farming', 'smelting', 'grinding', 'blacksmithing', 'cooking'] as const;
export type Skill = (typeof SKILLS)[number];

export const SKILL_ICON: Record<Skill, string> = {
  mining: '⛏️', farming: '🌾', smelting: '🔥', grinding: '⚙️', blacksmithing: '🔨', cooking: '🍳',
};
export const TOOL_NAMES: Record<Skill, string> = {
  mining: 'Pickaxe', farming: 'Hoe', smelting: 'Bellows', grinding: 'Millstone', blacksmithing: 'Hammer', cooking: 'Pan',
};

/** Level n requires 50 * (n-1)^2 total xp. */
export const levelFromXp = (xp: number) => Math.floor(Math.sqrt(xp / 50)) + 1;
export const xpForLevel = (level: number) => 50 * (level - 1) ** 2;

export interface Tier { name: string; minLevel: number; rewardMult: number; xpMult: number }
export const TIERS: Tier[] = [
  { name: 'Novice', minLevel: 1, rewardMult: 1, xpMult: 1 },
  { name: 'Adept', minLevel: 5, rewardMult: 1.8, xpMult: 1.5 },
  { name: 'Expert', minLevel: 10, rewardMult: 3, xpMult: 2.2 },
  { name: 'Master', minLevel: 20, rewardMult: 5, xpMult: 3 },
];

export const toolBonus = (toolLevel: number) => 1 + 0.2 * toolLevel;
export function toolCost(toolLevel: number): Delta {
  if (toolLevel === 0) return { stone: 10, ore: 3 };
  if (toolLevel === 1) return { stone: 30, ore: 12 };
  const m = 1.8 ** (toolLevel - 2);
  return toolLevel < 4 ? { bars: Math.round(8 * m), stone: Math.round(30 * m) } : { bars: Math.round(8 * m), gear: Math.round(3 * m) };
}

/** Mentee xp multiplier from level gap. Same level (or lower mentor) = no bonus. */
export function mentorMultiplier(mentorLevel: number, menteeLevel: number): number {
  const gap = mentorLevel - menteeLevel;
  if (gap <= 0) return 1;
  if (gap < 5) return 2;
  if (gap < 10) return 3;
  return 4;
}

// ---------- Buildings ----------

export const BUILDINGS = ['townhall', 'mine', 'farm', 'smelter', 'mill', 'forge', 'kitchen'] as const;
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
  townhall: { name: 'Town Hall', requires: 0, baseCost: { stone: 60, ore: 25, wheat: 40 }, color: '#c98b5a', blurb: 'Upgrade it to unlock new buildings.' },
  mine: { name: 'Mine', skill: 'mining', requires: 1, baseCost: { stone: 30, wheat: 15 }, color: '#8d8a87', blurb: 'Dig for stone, ore and gems. Miners also dig while you are away.' },
  farm: { name: 'Farm', skill: 'farming', requires: 1, baseCost: { stone: 20, wheat: 25 }, color: '#d9b44a', blurb: 'One shared field. Till, plant, wait, harvest.' },
  smelter: { name: 'Smelter', skill: 'smelting', requires: 2, baseCost: { stone: 60, ore: 30 }, color: '#b5523b', blurb: 'Smelt ore into metal bars.' },
  mill: { name: 'Mill', skill: 'grinding', requires: 2, baseCost: { stone: 40, wheat: 50 }, color: '#e6d3a3', blurb: 'Grind wheat into flour.' },
  forge: { name: 'Forge', skill: 'blacksmithing', requires: 3, baseCost: { stone: 80, bars: 25 }, color: '#5a5f6b', blurb: 'Hammer bars into gear.' },
  kitchen: { name: 'Kitchen', skill: 'cooking', requires: 3, baseCost: { stone: 50, flour: 25, wheat: 30 }, color: '#d98a6c', blurb: 'Cook flour and wheat into meals.' },
};
export const SKILL_BUILDING = Object.fromEntries(
  BUILDINGS.filter((b) => BUILDING_DEFS[b].skill).map((b) => [BUILDING_DEFS[b].skill, b]),
) as Record<Skill, BuildingId>;

export const TOWNHALL_MAX = 5;

export function upgradeCost(id: BuildingId, currentLevel: number): Delta {
  const m = 1.7 ** currentLevel;
  const out: Delta = {};
  for (const [r, v] of Object.entries(BUILDING_DEFS[id].baseCost)) out[r as Resource] = Math.round(v! * m);
  // Later levels need refined goods, so the whole chain matters.
  if (currentLevel >= 2) out.bars = (out.bars ?? 0) + Math.round(10 * 1.6 ** (currentLevel - 2));
  if (currentLevel >= 3) out.gear = (out.gear ?? 0) + Math.round(5 * 1.6 ** (currentLevel - 3));
  if (currentLevel >= 3) out.meals = (out.meals ?? 0) + Math.round(5 * 1.6 ** (currentLevel - 3));
  return out;
}

/** Real time to go from currentLevel to currentLevel+1. */
export function buildDurationMs(id: BuildingId, currentLevel: number): number {
  const minutes = 2 * 3 ** currentLevel; // 2m, 6m, 18m, 54m, 2.7h, 8h…
  return minutes * 60_000 * (id === 'townhall' ? 1.5 : 1);
}

export interface Building {
  level: number; // target level (includes one under construction)
  readyAt: number; // ms; construction done when now >= readyAt
  lastCollected: number; // ms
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

// ---------- Crafting skills (converter mini-games) ----------

export interface Recipe { input: Delta; output: Delta }
export const RECIPES: Partial<Record<Skill, Recipe>> = {
  smelting: { input: { ore: 2 }, output: { bars: 1 } },
  grinding: { input: { wheat: 2 }, output: { flour: 1 } },
  blacksmithing: { input: { bars: 2 }, output: { gear: 1 } },
  cooking: { input: { flour: 1, wheat: 1 }, output: { meals: 1 } },
};
export function maxCrafts(res: Resources, recipe: Recipe) {
  return Math.min(...Object.entries(recipe.input).map(([r, v]) => Math.floor(res[r as Resource] / v!)));
}

export interface RunResult { gain: Delta; cost: Delta; xp: number }

/** Successful crafts → result, with tier and tool bonuses on output. */
export function craftResult(skill: Skill, tierIdx: number, successes: number, toolLevel: number): RunResult {
  const recipe = RECIPES[skill]!;
  const tier = TIERS[tierIdx];
  const cost: Delta = {};
  for (const [r, v] of Object.entries(recipe.input)) cost[r as Resource] = v! * successes;
  const gain: Delta = {};
  for (const [r, v] of Object.entries(recipe.output))
    gain[r as Resource] = Math.floor(v! * successes * tier.rewardMult * toolBonus(toolLevel));
  return { gain, cost, xp: Math.floor(successes * 6 * tier.xpMult) };
}

// ---------- Farm ----------

export const FARM_COLS = 6;
export const FARM_ROWS = 4;
export const FARM_TILES = FARM_COLS * FARM_ROWS;
/** Usable tiles by farm level. */
export const farmSize = (farmLevel: number) => Math.min(FARM_TILES, 4 + farmLevel * 4);

// Land gets tougher (and better) the further out it is: starter plots are ready to plant,
// forest needs a strong hoe and a long clearing job but gives the richest soil.
export type Terrain = 'plot' | 'grass' | 'rocky' | 'forest';
export interface TerrainDef { name: string; icon: string; grade: number; hoe: number; workMs: number }
export const TERRAIN: Record<Terrain, TerrainDef> = {
  plot: { name: 'Starter plot', icon: '🟫', grade: 0, hoe: 0, workMs: 0 },
  grass: { name: 'Meadow', icon: '🌿', grade: 1, hoe: 0, workMs: 30_000 },
  rocky: { name: 'Rocky ground', icon: '🪨', grade: 2, hoe: 1, workMs: 3 * 60_000 },
  forest: { name: 'Forest', icon: '🌲', grade: 3, hoe: 3, workMs: 12 * 60_000 },
};
export const SOIL_NAMES = ['Poor soil', 'Good soil', 'Rich soil', 'Loamy soil'];
/** Fixed layout: index order is also unlock order as the farm grows. */
export function terrainAt(idx: number): Terrain {
  if (idx < 4) return 'plot';
  if (idx < 12) return 'grass';
  if (idx < 18) return 'rocky';
  return 'forest';
}

export type TileState =
  | { s: 'wild' }
  | { s: 'tilling'; start: number; until: number; by: string }
  | { s: 'tilled'; g?: number }
  | { s: 'growing'; seed: SeedId; planted: number; until: number; fert?: boolean; g?: number };
export interface FarmTile { idx: number; state: TileState; rev: number }

export type SeedId = 'sprouts' | 'wheat' | 'barley' | 'golden';
export interface SeedDef { name: string; minLevel: number; minSoil: number; growMs: number; yield: number; cost: Delta; icon: string }
export const SEEDS: Record<SeedId, SeedDef> = {
  sprouts: { name: 'Sprouts', minLevel: 1, minSoil: 0, growMs: 40_000, yield: 2, cost: {}, icon: '🥬' },
  wheat: { name: 'Wheat', minLevel: 1, minSoil: 1, growMs: 10 * 60_000, yield: 8, cost: {}, icon: '🌾' },
  barley: { name: 'Barley', minLevel: 5, minSoil: 2, growMs: 45 * 60_000, yield: 35, cost: { wheat: 4 }, icon: '🌿' },
  golden: { name: 'Golden wheat', minLevel: 10, minSoil: 3, growMs: 3 * 3_600_000, yield: 140, cost: { wheat: 15, gems: 1 }, icon: '✨' },
};
export const FERTILIZER_LEVEL = 3;
export const FERTILIZER_COST: Delta = { flour: 2 };

/** Time to work a tile: tougher land takes longer; skill and hoe speed it up. */
export const tillMs = (terrain: Terrain, farmingLevel: number, hoe: number) =>
  Math.round(TERRAIN[terrain].workMs / (1 + 0.08 * (farmingLevel - 1) + 0.3 * hoe));
/** Tiles one player can work at once. */
export const workSlots = (farmingLevel: number) => 1 + Math.floor(farmingLevel / 5);

/** Effective view of a tile at `now`: starter plots start tilled; finished work → tilled. */
export function tileView(t: TileState, now: number, idx: number): TileState & { ripe?: boolean } {
  const terrain = terrainAt(idx);
  if (t.s === 'wild' && terrain === 'plot') return { s: 'tilled', g: 0 };
  if (t.s === 'tilling' && now >= t.until) return { s: 'tilled', g: TERRAIN[terrain].grade };
  if (t.s === 'growing') return { ...t, ripe: now >= t.until };
  return t;
}
export const soilGrade = (t: TileState) => ('g' in t && t.g !== undefined ? t.g : 0);

export function harvestResult(seed: SeedId, grade: number, farmingLevel: number, hoe: number): RunResult {
  const def = SEEDS[seed];
  return {
    gain: { wheat: Math.floor(def.yield * (1 + 0.25 * grade) * (1 + 0.05 * (farmingLevel - 1)) * toolBonus(hoe)) },
    cost: {},
    xp: Math.max(2, Math.round(def.growMs / 60_000) * 2 + 3),
  };
}

// ---------- Mining (dig-down) ----------

/** Damage per swing: weak at first (dirt takes 2 hits), each pickaxe level adds half a hit. */
export const pickaxePower = (pick: number) => 0.5 + 0.5 * pick;
/** Seconds per mining run: a little longer as you level. */
export const mineRunSeconds = (miningLevel: number) => 60 + Math.min(60, (miningLevel - 1) * 2);

// ---------- Perks: per-player upgrades beyond the main tool ----------

export const PERKS = ['swing', 'stride'] as const;
export type PerkId = (typeof PERKS)[number];
export const PERK_DEFS: Record<PerkId, { name: string; icon: string; skill: Skill; blurb: string }> = {
  swing: { name: 'Swing speed', icon: '💪', skill: 'mining', blurb: 'Shorter cooldown between pickaxe swings' },
  stride: { name: 'Boots', icon: '🥾', skill: 'mining', blurb: 'Shorter cooldown between steps' },
};
export const swingCooldownMs = (lvl: number) => Math.max(90, Math.round(700 * 0.8 ** lvl));
export const moveCooldownMs = (lvl: number) => Math.max(70, Math.round(400 * 0.8 ** lvl));
/** Cheap first levels so new players feel the speed-up quickly; steeper after. */
export function perkCost(lvl: number): Delta {
  if (lvl === 0) return { stone: 8 };
  if (lvl === 1) return { stone: 20, ore: 5 };
  const m = 1.7 ** (lvl - 2);
  return lvl < 4 ? { stone: Math.round(50 * m), ore: Math.round(20 * m) } : { bars: Math.round(8 * m), stone: Math.round(60 * m) };
}

// ---------- Town ----------

export interface Player {
  id: string;
  name: string;
  xp: Record<Skill, number>;
  tools: Record<Skill | PerkId, number>; // main tool level per skill + perk levels
}
export interface FeedEntry { t: number; text: string }

export interface Town {
  code: string;
  name: string;
  createdAt: number;
  resources: Resources;
  buildings: Record<BuildingId, Building>;
  farm: FarmTile[];
  players: Player[];
  feed: FeedEntry[];
}

const zeroSkills = () => Object.fromEntries(SKILLS.map((s) => [s, 0])) as Record<Skill, number>;
const zeroTools = () => Object.fromEntries([...SKILLS, ...PERKS].map((s) => [s, 0])) as Record<Skill | PerkId, number>;
export function normalizePlayer(id: string, name: string, xp: object, tools: object): Player {
  return { id, name, xp: { ...zeroSkills(), ...xp }, tools: { ...zeroTools(), ...tools } };
}

export const upgradeToolCost = (key: Skill | PerkId, lvl: number) =>
  (PERKS as readonly string[]).includes(key) ? perkCost(lvl) : toolCost(lvl);

// ---------- Pure actions (used for instant local updates) ----------

function clone(t: Town): Town { return structuredClone(t); }
function pay(t: Town, d: Delta) {
  if (!canAfford(t.resources, d)) throw new Error('Not enough resources');
  addDelta(t.resources, d, -1);
}

export const actions = {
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

  applyRun(town: Town, meId: string, skill: Skill, r: RunResult, mentorMult: number): Town {
    const t = clone(town);
    pay(t, r.cost);
    addDelta(t.resources, r.gain);
    t.players.find((p) => p.id === meId)!.xp[skill] += Math.floor(r.xp * mentorMult);
    return t;
  },

  upgradeTool(town: Town, meId: string, key: Skill | PerkId): Town {
    const t = clone(town);
    const me = t.players.find((p) => p.id === meId)!;
    pay(t, upgradeToolCost(key, me.tools[key]));
    me.tools[key]++;
    return t;
  },

  // Farm — each returns the new town and the tile that changed.
  till(town: Town, me: Player, idx: number, now: number) {
    const t = clone(town);
    const tile = t.farm[idx];
    if (tileView(tile.state, now, idx).s !== 'wild') throw new Error('Tile is not wild');
    const terrain = terrainAt(idx);
    if (me.tools.farming < TERRAIN[terrain].hoe) throw new Error(`${TERRAIN[terrain].name} needs a level ${TERRAIN[terrain].hoe} hoe`);
    const lvl = levelFromXp(me.xp.farming);
    const busy = t.farm.filter((f) => f.state.s === 'tilling' && f.state.by === me.id && now < f.state.until).length;
    if (busy >= workSlots(lvl)) throw new Error(`You can work ${workSlots(lvl)} tile(s) at once`);
    tile.state = { s: 'tilling', start: now, until: now + tillMs(terrain, lvl, me.tools.farming), by: me.id };
    tile.rev++;
    return { town: t, tile };
  },
  plant(town: Town, me: Player, idx: number, seed: SeedId, now: number) {
    const t = clone(town);
    const tile = t.farm[idx];
    const def = SEEDS[seed];
    const v = tileView(tile.state, now, idx);
    if (v.s !== 'tilled') throw new Error('Till the tile first');
    if (levelFromXp(me.xp.farming) < def.minLevel) throw new Error(`Needs farming level ${def.minLevel}`);
    const g = soilGrade(v);
    if (g < def.minSoil) throw new Error(`${def.name} needs ${SOIL_NAMES[def.minSoil].toLowerCase()} or better`);
    pay(t, def.cost);
    tile.state = { s: 'growing', seed, planted: now, until: now + def.growMs, g };
    tile.rev++;
    return { town: t, tile, cost: def.cost };
  },
  fertilize(town: Town, me: Player, idx: number, now: number) {
    const t = clone(town);
    const tile = t.farm[idx];
    const st = tile.state;
    if (st.s !== 'growing' || st.fert || now >= st.until) throw new Error('Nothing to fertilize');
    if (levelFromXp(me.xp.farming) < FERTILIZER_LEVEL) throw new Error(`Needs farming level ${FERTILIZER_LEVEL}`);
    pay(t, FERTILIZER_COST);
    tile.state = { ...st, fert: true, until: now + Math.round((st.until - now) / 2) };
    tile.rev++;
    return { town: t, tile, cost: FERTILIZER_COST };
  },
  harvest(town: Town, me: Player, idx: number, now: number) {
    const t = clone(town);
    const tile = t.farm[idx];
    const st = tile.state;
    if (st.s !== 'growing' || now < st.until) throw new Error('Not ripe yet');
    const r = harvestResult(st.seed, soilGrade(st), levelFromXp(me.xp.farming), me.tools.farming);
    addDelta(t.resources, r.gain);
    t.players.find((p) => p.id === me.id)!.xp.farming += r.xp;
    tile.state = { s: 'tilled', g: soilGrade(st) };
    tile.rev++;
    return { town: t, tile, result: r };
  },
};
