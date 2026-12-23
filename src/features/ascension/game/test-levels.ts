import { WALL_WIDTH } from './constants';
import type { Hold, Ledge, Level } from './level';

/** Petite voie écrite à la main pour tester une mécanique isolée. */
export function handmadeLevel(holds: Omit<Hold, 'id'>[], ledges: Omit<Ledge, 'id'>[] = []): Level {
  const ground: Ledge = { id: 0, x1: 0, x2: WALL_WIDTH, y: 0, relay: 0, summit: false };
  const allLedges = [ground, ...ledges.map((ledge, i) => ({ ...ledge, id: i + 1 }))];
  const summit = allLedges.find(ledge => ledge.summit) ?? { id: allLedges.length, x1: 0, x2: 1, y: 99_999, relay: -1, summit: true };
  if (!allLedges.includes(summit)) allLedges.push(summit);
  const sorted = [...holds].sort((a, b) => a.y - b.y).map((hold, id) => ({ ...hold, id }));
  return {
    seed: 1,
    width: WALL_WIDTH,
    height: summit.y,
    holds: sorted,
    ledges: allLedges,
    features: [],
    zones: [{ id: 'rock', name: 'Test', from: -Infinity, to: Infinity }],
    relays: allLedges.filter(ledge => ledge.relay >= 0).length,
    windFrom: Infinity,
    summit,
  };
}
