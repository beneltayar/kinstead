import { describe, expect, it } from 'vitest';
import { BAG_SLOTS, actions, buildDurationMs, goals, inSeason, workersAt, inv, spare, upgradeCost, isDone, levelFromXp, pendingProduction, stats, tileView, xpForLevel, hitRaid, claimRaid, raidShare, raidHp, raidOf, raidReward } from '../game.ts';
import { SURFACE, Tile, VEIN_SIZE, act, createRun, dailyVein, deepFind, generate, tick } from '../features/mine/engine.ts';
import { changedEntities, withBumpedRevs } from '../registry.ts';
import { T0, makeTown } from './helpers.ts';

describe('stats', () => {
  it('base values for a new player', () => {
    const s = stats(makeTown(), 'a', T0);
    expect(s.swingMs).toBe(700);
    expect(s.wateringMs).toBe(60_000);
    expect(s['xp.mining']).toBe(1);
  });
  it('tools, perks and mentoring change stats', () => {
    const t = makeTown();
    t.players[0].tools.mining = 2;
    t.players[0].xp.mining = xpForLevel(6); // swing perk lv 3
    const a = stats(t, 'a', T0);
    expect(a.pickPower).toBe(1.5);
    expect(a.swingMs).toBe(Math.round(700 * 0.8 ** 3));
    expect(stats(t, 'b', T0)['xp.mining']).toBe(2); // 5-level gap → ×2
  });
});

describe('buildings', () => {
  it('upgrade pays, takes time, then counts', () => {
    const t = actions.startUpgrade(makeTown(), 'mine', T0);
    expect(t.buildings.mine.level).toBe(2);
    expect(t.resources.stone).toBeLessThan(1000);
    expect(t.buildings.mine.readyAt).toBe(T0 + buildDurationMs('mine', 1));
  });
  it('idle production is never negative', () => {
    const t = makeTown();
    t.buildings.mine = { level: 1, readyAt: T0, lastCollected: T0 + 5000 };
    expect(pendingProduction(t, 'mine', T0)).toEqual({});
  });
});

describe('farm', () => {
  it('crops only grow while wet', () => {
    let t = makeTown({ code: 'DRY' });
    t = actions.plant(t, t.players[0], 0, 'sprouts', T0).town;
    const v = tileView(t.farm[0].state, T0 + 10 * 60_000, 0, t.code);
    // never watered: grows only during rain, if any
    expect(v.s === 'growing' && (v.grownNow ?? 0) <= 40_000).toBe(true);
    t = actions.water(t, t.players[0], 0, T0).town;
    const w = tileView(t.farm[0].state, T0 + 60_000, 0, t.code);
    expect(w.s === 'growing' && w.ripe).toBe(true);
  });
  it('harvest gives wheat and xp', () => {
    let t = makeTown();
    t = actions.plant(t, t.players[0], 0, 'sprouts', T0).town;
    t = actions.sprinkler({ ...t, players: t.players.map((p) => ({ ...p, xp: { ...p.xp, farming: xpForLevel(3) } })) }, { ...t.players[0], xp: { ...t.players[0].xp, farming: xpForLevel(3) } }, 0, T0).town;
    const r = actions.harvest(t, t.players[0], 0, T0 + 41_000);
    expect(r.result.gain.wheat).toBeGreaterThan(0);
    expect(r.town.players[0].xp.farming).toBeGreaterThan(t.players[0].xp.farming);
  });
});

describe('mine engine', () => {
  const s = { swingMs: 700, moveMs: 400, pickPower: 0.5, maxEnergy: 100, 'yield.mining': 1 };
  it('passing out loses the backpack', () => {
    const r = createRun({ tier: 0, depth: 26, stats: s, seed: 1 }, 0);
    let now = 0;
    while (!r.over && now < 600_000) { now += 50; act(r, 0, 1, now); tick(r, now); }
    expect(r.failed).toBe(true);
    expect(Object.keys(r.carried)).toHaveLength(0);
  });
});

describe('generic sync diff', () => {
  it('finds exactly the entities an action changed', () => {
    const before = makeTown();
    const after = actions.plant(before, before.players[0], 0, 'sprouts', T0).town;
    const ch = changedEntities(before, after);
    expect(ch.map((c) => `${c.row.kind}:${c.row.key}`)).toEqual(['farm:0']);
    expect(ch[0].prevRev).toBe(0);
    const up = changedEntities(before, actions.startUpgrade(before, 'mine', T0));
    expect(up.map((c) => c.row.key)).toEqual(['mine']);
  });
});

describe('xp curve', () => {
  it('exact thresholds give the new level', () => {
    for (let l = 1; l <= 40; l++) {
      expect(levelFromXp(xpForLevel(l))).toBe(l);
      if (l > 1) expect(levelFromXp(xpForLevel(l) - 1)).toBe(l - 1);
    }
  });
});

describe('items', () => {
  const withItems = (bag: Record<string, number>, wages = 100) => {
    const t = makeTown();
    t.players[0].state = { inv: { bag, equip: {}, wages, boosts: [] } };
    return t;
  };
  it('crafting a pickaxe equips it, changes stats and costs wages', () => {
    const t = actions.craft(withItems({ wood: 2 }), 'a', 'pickaxe:1', T0);
    expect(inv(t.players[0]).wages).toBe(90);
    expect(stats(t, 'a', T0).pickPower).toBe(1);
  });
  it('full bag refuses pickups', () => {
    const full = Object.fromEntries(Array.from({ length: BAG_SLOTS }, (_, i) => [`x${i}`, 1]));
    expect(() => actions.take({ ...withItems(full), storage: { items: { wood: 1 }, rev: 0 } }, 'a', 'wood', 1)).toThrow(/full/);
  });
  it('planting uses seeds from the bag, then the town storage', () => {
    const t0 = makeTown({ storage: { items: { 'seed:wheat': 1 }, rev: 0 } });
    t0.farm[4].state = { s: 'tilled', g: 1 };
    const t1 = actions.plant(t0, t0.players[0], 4, 'wheat', T0).town;
    expect(t1.storage!.items['seed:wheat']).toBeUndefined();
    t1.farm[5].state = { s: 'tilled', g: 1 };
    expect(() => actions.plant(t1, t1.players[0], 5, 'wheat', T0)).toThrow(/seeds/);
  });
  it('wages are earned from runs; gear is bought with wages, seeds with town coins', () => {
    const t = actions.applyRun(makeTown(), 'a', 'mining', { gain: {}, cost: {}, xp: 50 }, 1);
    expect(inv(t.players[0]).wages).toBe(10);
    const m = makeTown(); m.buildings.market.level = 1; m.resources.coins = 10;
    const b = actions.buy(m, 'a', 'seed:wheat', 2, T0);
    expect(b.resources.coins).toBe(4);
    expect(b.storage!.items['seed:wheat']).toBe(2);
  });
});

describe('town projects', () => {
  it('finishing a project gives everyone its bonus', () => {
    let t = makeTown();
    t.buildings.townhall.level = 2;
    t.resources.coins = 200;
    t.players[0].state = { inv: { bag: { wood: 10 }, equip: {}, wages: 0, boosts: [] } };
    for (const [k, n] of Object.entries({ stone: 600, ore: 150, coins: 150, wood: 10 })) t = actions.contribute(t, 'a', 'well', k, n, T0);
    expect(isDone(t, 'well')).toBe(true);
    expect(stats(t, 'b', T0).wateringMs).toBe(75_000);
    expect(() => actions.contribute(t, 'a', 'well', 'stone', 1, T0)).toThrow();
  });
});

describe('gear upgrades', () => {
  it('crafting the next tier replaces the equipped piece; deep ore can hold nuggets', () => {
    const t = makeTown();
    t.players[0].state = { inv: { bag: { wood: 10, nugget: 4 }, equip: {}, wages: 100, boosts: [] } };
    expect(() => actions.craft(t, 'a', 'pickaxe:2', T0)).toThrow(/first/);
    const t2 = actions.craft(actions.craft(t, 'a', 'pickaxe:1', T0), 'a', 'pickaxe:2', T0);
    expect(inv(t2.players[0]).equip.pickaxe).toBe('pickaxe:2');
    expect(inv(t2.players[0]).bag['pickaxe:1']).toBeUndefined();
    expect(deepFind(Tile.Ore, 5, 0)).toBeUndefined();
    expect(deepFind(Tile.Ore, 30, 0.01)).toBe('nugget');
  });
});

describe('mine hazards', () => {
  it('breaking a gas pocket costs energy', () => {
    const r = createRun({ tier: 0, depth: 80, seed: 1, stats: { swingMs: 100, moveMs: 100, pickPower: 9, maxEnergy: 100, 'yield.mining': 1 } }, 0);
    r.grid[r.py + 1][r.px] = Tile.Gas;
    const before = r.energy;
    const res = act(r, 0, 1, 1000);
    expect(res && 'gas' in res && res.gas).toBe(true);
    expect(before - r.energy).toBeGreaterThanOrEqual(25);
  });
});

describe('sync revs', () => {
  it('each change bumps the entity rev so queued writes chain', () => {
    let t = makeTown();
    t.buildings.townhall.level = 2;
    t = withBumpedRevs(t, actions.contribute(t, 'a', 'well', 'stone', 10, T0));
    t = withBumpedRevs(t, actions.contribute(t, 'a', 'well', 'stone', 10, T0));
    expect(t.projects!.well!.rev).toBe(2);
  });
  it('storage, forage and buildings chain revs too', () => {
    let t = makeTown();
    t.players[0].state = { inv: { bag: { wood: 5 }, equip: {}, wages: 0, boosts: [] } };
    t = withBumpedRevs(t, actions.deposit(t, 'a', 'wood', 1));
    t = withBumpedRevs(t, actions.deposit(t, 'a', 'wood', 1));
    expect(t.storage!.rev).toBe(2);
    const b0 = t.buildings.mine.rev ?? 0;
    t.resources = { ...t.resources, stone: 1e6, ore: 1e6, wheat: 1e6, coins: 1e6 };
    t = withBumpedRevs(t, actions.startUpgrade(t, 'mine', T0));
    expect(t.buildings.mine.rev).toBe(b0 + 1);
  });
});

describe('records', () => {
  it('a run stores your deepest dive', () => {
    const t = actions.applyRun(makeTown(), 'a', 'mining', { gain: {}, cost: {}, xp: 5, depth: 23 }, 1);
    expect((t.players[0].state.best as Record<string, number>).depth).toBe(23);
  });
});

describe('goals', () => {
  it('new players get first steps; the Town Hall goal points at what is scarcest', () => {
    const t = makeTown();
    const g = goals(t, t.players[0], T0);
    expect(g.some((x) => x.text.startsWith('Start here'))).toBe(true);
    t.resources = { ...t.resources, stone: 0, ore: 1e6, wheat: 1e6 };
    const thGoal = goals(t, t.players[0], T0).find((x) => x.text.startsWith('Town Hall'))!;
    expect(thGoal.text).toContain('most needed');
    expect(thGoal.open).toBe('mine');
  });
});

describe('daily vein', () => {
  it('is stable for a day, reachable, and richer in ore', () => {
    const v = dailyVein('ABCD', T0, 40);
    expect(dailyVein('ABCD', T0 + 1000, 40)).toBe(v);
    expect(v).toBeGreaterThanOrEqual(4);
    expect(v + VEIN_SIZE).toBeLessThanOrEqual(40);
    const ore = (g: Tile[][]) => g.slice(SURFACE + v, SURFACE + v + VEIN_SIZE).flat().filter((t) => t === Tile.Ore).length;
    expect(ore(generate(0, 7, 40, v))).toBeGreaterThan(ore(generate(0, 7, 40)));
  });
});

describe('market', () => {
  it('only sells what the next Town Hall does not need', () => {
    const t = makeTown();
    t.buildings.market = { level: 1 } as never;
    const need = upgradeCost('townhall', t.buildings.townhall.level).stone ?? 0;
    t.resources.stone = need + 10;
    expect(spare(t, 'stone')).toBe(10);
    expect(() => actions.sell(t, 'stone', 20, T0)).toThrow();
    t.buildings.townhall.level = 5; // maxed: everything is spare
    expect(spare(t, 'stone')).toBe(need + 10);
  });
});

describe('seasons', () => {
  it('one paid crop is in season per week', () => {
    const a = inSeason(T0), b = inSeason(T0 + 7 * 86_400_000);
    expect(a).not.toBe('sprouts');
    expect(a).not.toBe(b);
  });
});

describe('posts', () => {
  it('a posted player adds town output; moving banks what was made', () => {
    const t0 = makeTown();
    const me = t0.players[0].id;
    t0.buildings.mine = { level: 1, readyAt: T0, lastCollected: T0 };
    const t = actions.post(t0, me, 'mine', T0);
    expect(workersAt(t, 'mine').map((p) => p.id)).toEqual([me]);
    const hour = T0 + 3_600_000;
    expect(pendingProduction(t, 'mine', hour).stone).toBe(10 + 3);
    const moved = actions.post(t, me, null, hour);
    expect(moved.resources.stone).toBe(t.resources.stone + 13);
    expect(workersAt(moved, 'mine')).toEqual([]);
  });
  it('slow producers add up across collects (fractions carry over)', () => {
    const t0 = makeTown();
    const me = t0.players[0].id;
    t0.buildings.forge = { level: 1, readyAt: T0, lastCollected: T0 };
    let t = actions.post(t0, me, 'forge', T0); // 0.3 gear/h
    for (let h = 1; h <= 10; h++) t = actions.collect(t, T0 + h * 3_600_000).town; // ten collects of 0.3
    expect(t.resources.gear - t0.resources.gear).toBe(3); // never lost to rounding
  });
});

describe('goals list', () => {
  it('is capped at four and nudges players without a post, until they take one', () => {
    const t = makeTown();
    t.buildings.mine = { level: 1, readyAt: T0, lastCollected: T0 };
    t.buildings.farm = { level: 1, readyAt: T0, lastCollected: T0 };
    const me = t.players[0];
    expect(goals(t, me, T0).length).toBeLessThanOrEqual(4);
    expect(goals(t, me, T0).some((g) => g.icon === '👷')).toBe(true);
    const posted = actions.post(t, me.id, 'mine', T0);
    expect(goals(posted, posted.players[0], T0).some((g) => g.icon === '👷')).toBe(false);
  });
});

describe('raids', () => {
  it('dives wear the weekly boss down; the final blow pays the town once', () => {
    const t = makeTown();
    const hp = raidHp(t);
    const coins = t.resources.coins;
    let u = hitRaid(t, t.players[0].id, hp - 1, T0);
    expect(raidOf(u, T0).doneAt).toBeUndefined();
    u = hitRaid(u, t.players[1]?.id ?? t.players[0].id, 5, T0);
    expect(raidOf(u, T0).doneAt).toBe(T0);
    expect(u.resources.coins).toBe(coins + raidReward(t).coins!);
    expect(hitRaid(u, t.players[0].id, 50, T0)).toBe(u); // already beaten
    expect(raidOf(u, T0 + 7 * 86_400_000).dmg).toEqual({}); // next week: a fresh boss
  });
});

describe('raid goal', () => {
  it('appears once the boss is below a quarter hp', () => {
    const t = makeTown();
    const me = t.players[0];
    const has = (u: typeof t) => goals(u, u.players[0], T0).some((g) => g.text.includes('one more dive'));
    expect(has(t)).toBe(false);
    expect(has(hitRaid(t, me.id, Math.ceil(raidHp(t) * 0.8), T0))).toBe(true);
  });
});

describe('raid share', () => {
  it('each hitter claims wages for their hits once, after the win', () => {
    const t = makeTown();
    const id = t.players[0].id;
    let u = hitRaid(t, id, 100, T0);
    expect(raidShare(u, id, T0)).toBe(0); // not beaten yet
    u = hitRaid(u, id, raidHp(t), T0);
    const share = raidShare(u, id, T0);
    expect(share).toBeGreaterThan(0);
    const w0 = inv(u.players[0]).wages;
    u = claimRaid(u, id, T0);
    expect(inv(u.players[0]).wages).toBe(w0 + share);
    expect(raidShare(u, id, T0)).toBe(0);
    expect(() => claimRaid(u, id, T0)).toThrow();
  });
});
