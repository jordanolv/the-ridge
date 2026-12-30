import { REACH } from './constants';
import type { Level } from './level';
import { reachTargets, type ReachOrigin, type ReachTarget } from './reach';

export interface Spot extends ReachOrigin {
  mode: 'stand' | 'hang' | 'summit';
}

export function startSpot(level: Level): Spot {
  const ground = level.ledges[0];
  const firstHold = level.holds[0];
  const x = firstHold ? Math.max(ground.x1 + 4, Math.min(ground.x2 - 4, firstHold.x)) : level.width / 2;
  return { mode: 'stand', x, y: ground.y + REACH.standingHands, hold: -1, ledge: ground.id };
}

function arrival(level: Level, target: ReachTarget): Spot {
  if (target.kind === 'hold') return { mode: 'hang', x: target.x, y: target.y, hold: target.id, ledge: -1 };
  const ledge = level.ledges[target.id];
  return { mode: ledge.summit ? 'summit' : 'stand', x: Math.max(ledge.x1 + 4, Math.min(ledge.x2 - 4, target.x)), y: ledge.y + REACH.standingHands, hold: -1, ledge: ledge.id };
}

export const spotKey = (spot: ReachOrigin) => (spot.mode === 'hang' ? `h${spot.hold}` : `s${spot.ledge}:${spot.x}`);

/**
 * Parcourt tous les états atteignables depuis `start` et rend, dans l'ordre de découverte, ceux d'où
 * le but n'est plus atteignable : sans chute, un grimpeur qui y arrive y reste bloqué.
 */
export function strandedStates<S>(start: S, key: (state: S) => string, moves: (state: S) => S[], isGoal: (state: S) => boolean): string[] {
  const order: string[] = [];
  const goals: string[] = [];
  const before = new Map<string, string[]>();
  const queue = [start];
  const seen = new Set([key(start)]);
  while (queue.length > 0) {
    const state = queue.shift()!;
    const from = key(state);
    order.push(from);
    if (isGoal(state)) {
      goals.push(from);
      continue;
    }
    for (const next of moves(state)) {
      const to = key(next);
      const sources = before.get(to);
      if (sources) sources.push(from);
      else before.set(to, [from]);
      if (seen.has(to)) continue;
      seen.add(to);
      queue.push(next);
    }
  }
  const escapes = new Set(goals);
  const back = [...goals];
  while (back.length > 0) {
    for (const previous of before.get(back.pop()!) ?? []) {
      if (escapes.has(previous)) continue;
      escapes.add(previous);
      back.push(previous);
    }
  }
  return order.filter(state => !escapes.has(state));
}

export const strandedSpots = (level: Level) =>
  strandedStates<Spot>(startSpot(level), spotKey, spot => reachTargets(level, spot).map(target => arrival(level, target)), spot => spot.mode === 'summit');

/** Retire les prises où l'on resterait bloqué, jusqu'à ce qu'il n'y en ait plus ; les touches des autres ne bougent pas. */
export function withoutDeadEnds(level: Level): Level {
  for (;;) {
    const stranded = strandedSpots(level);
    if (stranded.length === 0) return level;
    const dropped = new Set(stranded.filter(key => key.startsWith('h')).map(key => Number(key.slice(1))));
    if (dropped.size === 0) throw new Error(`Voie ${level.seed} sans issue : ${stranded.join(', ')}`);
    const holds = level.holds.filter(hold => !dropped.has(hold.id)).map((hold, id) => ({ ...hold, id }));
    level = { ...level, holds };
  }
}
