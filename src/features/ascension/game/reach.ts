import { REACH } from './constants';
import { firstHoldAbove, type Level } from './level';

export type ReachTarget = { kind: 'hold'; id: number; x: number; y: number; d2: number } | { kind: 'ledge'; id: number; x: number; y: number; d2: number };

const R2 = REACH.radius * REACH.radius;

/**
 * La prise visée dans une direction : dans un cône de ±52° autour d'elle, à portée de bras, la
 * plus proche et la mieux alignée. Seules des opérations exactes (pas de racine ni de trigo) :
 * le serveur doit retomber sur le même choix que le navigateur.
 */
export function reachTarget(level: Level, x: number, y: number, dx: number, dy: number, excludeHold: number, excludeLedge: number): ReachTarget | null {
  if (dx === 0 && dy === 0) return null;
  const norm = dx * dx + dy * dy;
  let best: ReachTarget | null = null;
  let bestScore = 0;

  const consider = (target: Omit<ReachTarget, 'd2'>, tx: number, ty: number) => {
    const vx = tx - x;
    const vy = ty - y;
    const d2 = vx * vx + vy * vy;
    if (d2 > R2 || d2 === 0) return;
    const dot = vx * dx + vy * dy;
    if (dot <= 0 || dot * dot < REACH.coneCos2 * d2 * norm) return;
    const score = (dot * dot) / (d2 * d2);
    if (score > bestScore) {
      bestScore = score;
      best = { ...target, d2 } as ReachTarget;
    }
  };

  const { holds } = level;
  for (let i = firstHoldAbove(holds, y - REACH.radius); i < holds.length && holds[i].y <= y + REACH.radius; i++) {
    const hold = holds[i];
    if (hold.id !== excludeHold) consider({ kind: 'hold', id: hold.id, x: hold.x, y: hold.y }, hold.x, hold.y);
  }

  if (dy > 0) {
    for (const ledge of level.ledges) {
      if (ledge.id === excludeLedge || ledge.y <= y || ledge.y - y > REACH.radius) continue;
      if (x < ledge.x1 - REACH.ledgeSlack || x > ledge.x2 + REACH.ledgeSlack) continue;
      const lx = Math.max(ledge.x1 + 6, Math.min(ledge.x2 - 6, x));
      consider({ kind: 'ledge', id: ledge.id, x: lx, y: ledge.y + REACH.standingHands }, lx, ledge.y);
    }
  }

  return best;
}

/** La prise la plus proche dans un rayon, pour se rattraper en vol. */
export function catchHold(level: Level, x: number, y: number, radius: number, excludeHold: number): number {
  const { holds } = level;
  const r2 = radius * radius;
  let best = -1;
  let bestD2 = r2;
  for (let i = firstHoldAbove(holds, y - radius); i < holds.length && holds[i].y <= y + radius; i++) {
    const hold = holds[i];
    if (hold.id === excludeHold) continue;
    const vx = hold.x - x;
    const vy = hold.y - y;
    const d2 = vx * vx + vy * vy;
    if (d2 <= bestD2) {
      bestD2 = d2;
      best = hold.id;
    }
  }
  return best;
}
