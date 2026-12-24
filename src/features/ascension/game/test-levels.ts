import { WALL_WIDTH } from './constants';
import type { HoldKey } from './keys';
import { withKeys, type Hold, type Ledge, type Level } from './level';

type HandHold = Omit<Hold, 'id' | 'key'> & { key?: HoldKey; jete?: boolean };
type HandLedge = Omit<Ledge, 'id' | 'key'> & { key?: HoldKey };

/** Petite voie écrite à la main pour tester une mécanique isolée ; les touches non précisées sont tirées comme sur une vraie voie. */
export function handmadeLevel(holds: HandHold[], ledges: HandLedge[] = []): Level {
  const ground: HandLedge = { x1: 0, x2: WALL_WIDTH, y: 0, relay: 0, summit: false };
  const allLedges = [ground, ...ledges];
  if (!allLedges.some(ledge => ledge.summit)) allLedges.push({ x1: 0, x2: 1, y: 99_999, relay: -1, summit: true });
  const sorted = [...holds].sort((a, b) => a.y - b.y);
  const drafts = allLedges.map((ledge, id) => ({ ...ledge, id }));
  const keyed = withKeys(1, sorted, drafts);
  const finalHolds = keyed.holds.map((hold, i) => ({ ...hold, key: sorted[i].key ?? hold.key }));
  const finalLedges = keyed.ledges.map((ledge, i) => ({ ...ledge, key: allLedges[i].key ?? ledge.key }));
  const summit = finalLedges.find(ledge => ledge.summit)!;
  return {
    seed: 1,
    width: WALL_WIDTH,
    height: summit.y,
    holds: finalHolds,
    ledges: finalLedges,
    features: [],
    zones: [{ id: 'rock', name: 'Test', from: -Infinity, to: Infinity }],
    relays: finalLedges.filter(ledge => ledge.relay >= 0).length,
    windFrom: Infinity,
    summit,
  };
}
