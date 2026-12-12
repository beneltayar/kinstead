import { describe, expect, it } from 'vitest';
import { claimRaid, hitRaid, inv, raidHp, raidOf, raidReward, raidShare } from '../game.ts';
import { T0, makeTown } from './helpers.ts';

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
