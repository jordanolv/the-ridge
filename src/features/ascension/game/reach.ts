import { JETE, REACH, STEPS_PER_SECOND, WALK_SPEED } from './constants';
import { JETE_KEY, type HoldKey } from './keys';
import type { Hold, Level } from './level';

export interface ReachTarget {
  kind: 'hold' | 'ledge';
  id: number;
  key: HoldKey;
  x: number;
  y: number;
  d2: number;
  /** Depuis une vire, on longe d'abord la vire jusqu'à cette abscisse. */
  walkX: number;
}

export interface ReachOrigin {
  mode: string;
  x: number;
  y: number;
  hold: number;
  ledge: number;
}

/** Indice de la première prise dont y ≥ `y` (les prises sont triées par hauteur). */
export function firstHoldAbove(holds: readonly Hold[], y: number): number {
  let lo = 0;
  let hi = holds.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (holds[mid].y < y) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

const R2 = REACH.radius * REACH.radius;
const JETE_R2 = JETE.radius * JETE.radius;

/**
 * Les prises qu'une touche attrape depuis cette position, une au plus par touche : la plus haute,
 * puis la plus proche. Seules des opérations exactes (pas de racine ni de trigo) : le serveur doit
 * retomber sur le même choix que le navigateur.
 */
export function reachTargets(level: Level, origin: ReachOrigin): ReachTarget[] {
  const standing = origin.mode === 'stand';
  if (!standing && origin.mode !== 'hang') return [];
  const best = new Map<HoldKey, ReachTarget>();
  const cost = (target: ReachTarget) => target.d2 + (target.walkX - origin.x) * (target.walkX - origin.x);
  const offer = (target: ReachTarget) => {
    const current = best.get(target.key);
    if (!current || target.y > current.y || (target.y === current.y && cost(target) < cost(current))) best.set(target.key, target);
  };

  const ledge = standing ? level.ledges[origin.ledge] : null;
  const minY = ledge ? Math.max(ledge.y + REACH.aboveFeet, origin.y - REACH.below) : origin.y - REACH.below;
  const { holds } = level;
  for (let i = firstHoldAbove(holds, minY); i < holds.length && holds[i].y <= origin.y + JETE.radius; i++) {
    const hold = holds[i];
    if (hold.id === origin.hold) continue;
    const walkX = ledge ? Math.max(ledge.x1 + 4, Math.min(ledge.x2 - 4, hold.x)) : origin.x;
    const vx = hold.x - walkX;
    const vy = hold.y - origin.y;
    const d2 = vx * vx + vy * vy;
    const inReach = hold.key === JETE_KEY ? vy > 0 && d2 <= JETE_R2 : d2 <= R2;
    if (inReach) offer({ kind: 'hold', id: hold.id, key: hold.key, x: hold.x, y: hold.y, d2, walkX });
  }

  if (!standing) {
    for (const above of level.ledges) {
      if (above.y <= origin.y || above.y - origin.y > REACH.radius) continue;
      if (origin.x < above.x1 - REACH.ledgeSlack || origin.x > above.x2 + REACH.ledgeSlack) continue;
      const lx = Math.max(above.x1 + 6, Math.min(above.x2 - 6, origin.x));
      const vx = lx - origin.x;
      const vy = above.y - origin.y;
      const d2 = vx * vx + vy * vy;
      if (d2 <= R2) offer({ kind: 'ledge', id: above.id, key: above.key, x: lx, y: above.y + REACH.standingHands, d2, walkX: origin.x });
    }
  }

  return [...best.values()];
}

export const targetForKey = (level: Level, origin: ReachOrigin, key: HoldKey) => reachTargets(level, origin).find(target => target.key === key) ?? null;

export const walkSteps = (fromX: number, toX: number) => Math.floor((Math.abs(toX - fromX) * STEPS_PER_SECOND) / WALK_SPEED);
