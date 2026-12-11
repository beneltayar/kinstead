import express, { type Response } from 'express';
import { randomUUID, randomBytes } from 'node:crypto';
import {
  BUILDINGS, BUILDING_DEFS, SKILLS, TIERS, TOOL_NAMES,
  canAfford, levelFromXp, maxBuildingLevel, mentorMultiplier, miniGameReward,
  newPlayer, newTown, pendingProduction, toolCost, upgradeCost,
  type BuildingId, type Resource, type Resources, type Skill, type Town,
} from '../shared/game.ts';
import { load, save } from './store.ts';

const db = load();
const app = express();
app.use(express.json());

const fail = (res: Response, status: number, error: string) => res.status(status).json({ error });

function log(town: Town, text: string) {
  town.feed.unshift({ t: Date.now(), text });
  town.feed.length = Math.min(town.feed.length, 50);
}
function pay(town: Town, cost: Partial<Resources>) {
  for (const [r, v] of Object.entries(cost)) town.resources[r as Resource] -= v ?? 0;
}
function gain(town: Town, got: Partial<Resources>) {
  for (const [r, v] of Object.entries(got)) town.resources[r as Resource] += v ?? 0;
}

function getCtx(code: string, playerId: unknown, res: Response) {
  const town = db.towns[code.toUpperCase()];
  if (!town) return void fail(res, 404, 'Town not found');
  const player = town.players.find((p) => p.id === playerId);
  if (!player) return void fail(res, 403, 'Not a member of this town');
  return { town, player };
}

app.post('/api/towns', (req, res) => {
  const { townName, playerName } = req.body ?? {};
  if (!townName || !playerName) return fail(res, 400, 'townName and playerName required');
  let code: string;
  do code = randomBytes(3).toString('hex').toUpperCase(); while (db.towns[code]);
  const town = newTown(code, String(townName).slice(0, 40), Date.now());
  const player = newPlayer(randomUUID(), String(playerName).slice(0, 24));
  town.players.push(player);
  log(town, `${player.name} founded ${town.name} 🏡`);
  db.towns[code] = town;
  save(db);
  res.json({ code, playerId: player.id });
});

app.post('/api/towns/:code/join', (req, res) => {
  const town = db.towns[req.params.code.toUpperCase()];
  if (!town) return fail(res, 404, 'Town not found');
  const name = String(req.body?.playerName ?? '').slice(0, 24);
  if (!name) return fail(res, 400, 'playerName required');
  const player = newPlayer(randomUUID(), name);
  town.players.push(player);
  log(town, `${name} moved into town 👋`);
  save(db);
  res.json({ code: town.code, playerId: player.id });
});

app.get('/api/towns/:code', (req, res) => {
  const town = db.towns[req.params.code.toUpperCase()];
  if (!town) return fail(res, 404, 'Town not found');
  res.json({ town, now: Date.now() });
});

app.post('/api/towns/:code/collect', (req, res) => {
  const ctx = getCtx(req.params.code, req.body?.playerId, res);
  if (!ctx) return;
  const { town, player } = ctx;
  const now = Date.now();
  const got: Partial<Resources> = {};
  for (const id of BUILDINGS) {
    const b = town.buildings[id];
    const amt = pendingProduction(b, id, now);
    const r = BUILDING_DEFS[id].produces;
    if (r && amt > 0) got[r] = (got[r] ?? 0) + amt;
    b.lastCollected = now;
  }
  gain(town, got);
  const summary = Object.entries(got).map(([r, v]) => `${v} ${r}`).join(', ');
  if (summary) log(town, `${player.name} collected ${summary}`);
  save(db);
  res.json({ town, got });
});

app.post('/api/towns/:code/minigame', (req, res) => {
  const ctx = getCtx(req.params.code, req.body?.playerId, res);
  if (!ctx) return;
  const { town, player } = ctx;
  const { skill, tier, score, mentorId } = req.body as { skill: Skill; tier: number; score: number; mentorId?: string };
  if (!SKILLS.includes(skill) || !TIERS[tier]) return fail(res, 400, 'Bad skill or tier');
  const level = levelFromXp(player.xp[skill]);
  if (level < TIERS[tier].minLevel) return fail(res, 403, 'Tier locked');

  const r = miniGameReward(skill, tier, Number(score) || 0, player.tools[skill]);
  if (!canAfford(town.resources, r.cost)) return fail(res, 400, 'Not enough resources');

  let mult = 1;
  const mentor = mentorId ? town.players.find((p) => p.id === mentorId && p.id !== player.id) : undefined;
  if (mentor) mult = mentorMultiplier(levelFromXp(mentor.xp[skill]), level);
  const xp = Math.floor(r.xp * mult);

  pay(town, r.cost);
  gain(town, r.resources);
  player.xp[skill] += xp;
  const newLevel = levelFromXp(player.xp[skill]);
  if (newLevel > level) log(town, `${player.name} reached ${skill} level ${newLevel} 🎉`);
  save(db);
  res.json({ town, gained: r.resources, xp, mentorMult: mult });
});

app.post('/api/towns/:code/upgrade-building', (req, res) => {
  const ctx = getCtx(req.params.code, req.body?.playerId, res);
  if (!ctx) return;
  const { town, player } = ctx;
  const id = req.body.building as BuildingId;
  if (!BUILDINGS.includes(id)) return fail(res, 400, 'Bad building');
  const b = town.buildings[id];
  if (b.level >= maxBuildingLevel(town, id)) return fail(res, 400, 'Upgrade the Town Hall first');
  const cost = upgradeCost(id, b.level);
  if (!canAfford(town.resources, cost)) return fail(res, 400, 'Not enough resources');
  // Bank pending production before the rate changes.
  const r = BUILDING_DEFS[id].produces;
  if (r) town.resources[r] += pendingProduction(b, id, Date.now());
  b.lastCollected = Date.now();
  pay(town, cost);
  b.level++;
  log(town, `${player.name} ${b.level === 1 ? 'built' : 'upgraded'} the ${BUILDING_DEFS[id].name} (lv ${b.level}) 🔨`);
  save(db);
  res.json({ town });
});

app.post('/api/towns/:code/upgrade-tool', (req, res) => {
  const ctx = getCtx(req.params.code, req.body?.playerId, res);
  if (!ctx) return;
  const { town, player } = ctx;
  const skill = req.body.skill as Skill;
  if (!SKILLS.includes(skill)) return fail(res, 400, 'Bad skill');
  const cost = toolCost(player.tools[skill]);
  if (!canAfford(town.resources, cost)) return fail(res, 400, 'Not enough resources');
  pay(town, cost);
  player.tools[skill]++;
  log(town, `${player.name} upgraded their ${TOOL_NAMES[skill]} to lv ${player.tools[skill]}`);
  save(db);
  res.json({ town });
});

const PORT = Number(process.env.API_PORT ?? 3001);
app.listen(PORT, () => console.log(`Hearthvale server on http://localhost:${PORT}`));
