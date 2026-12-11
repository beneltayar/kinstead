import { emptyResources, normalizePlayer, FARM_TILES, type Town } from '../game.ts';

export const T0 = Date.UTC(2027, 0, 1);
export function makeTown(over: Partial<Town> = {}): Town {
  const b = (level: number) => ({ level, readyAt: T0, lastCollected: T0 });
  return {
    code: 'TEST', name: 'Test', createdAt: T0,
    resources: { ...emptyResources(), stone: 1000, ore: 1000, wheat: 1000, bars: 100, flour: 100, gear: 100, meals: 100, gems: 10 },
    buildings: { townhall: b(1), mine: b(1), farm: b(1), smelter: b(0), mill: b(0), market: b(0), forge: b(0), kitchen: b(0) },
    farm: Array.from({ length: FARM_TILES }, (_, idx) => ({ idx, state: { s: 'wild' as const }, rev: 0 })),
    players: [normalizePlayer('a', 'Ari', {}, {}), normalizePlayer('b', 'Bea', {}, {})],
    feed: [],
    ...over,
  };
}
