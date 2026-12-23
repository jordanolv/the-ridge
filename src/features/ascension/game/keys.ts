import { REACH } from './constants';
import { createRng } from './rng';

/** Codes physiques (`KeyboardEvent.code`) : ZQSD en AZERTY et WASD en QWERTY tombent sur les mêmes. */
export const GRIP_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD'] as const;
export const JETE_KEY = 'Space';
export const HOLD_KEYS = [...GRIP_KEYS, JETE_KEY] as const;

export type GripKey = (typeof GRIP_KEYS)[number];
export type HoldKey = (typeof HOLD_KEYS)[number];

export const isHoldKey = (value: unknown): value is HoldKey => typeof value === 'string' && (HOLD_KEYS as readonly string[]).includes(value);

/** Deux prises plus proches que ça peuvent s'allumer ensemble : elles prennent des touches différentes. */
const CONFLICT_RADIUS = REACH.radius * 1.3;
const CONFLICT_R2 = CONFLICT_RADIUS * CONFLICT_RADIUS;
const KEY_SALT = 0x51ed27f3;

export interface KeySpot {
  x1: number;
  x2: number;
  y: number;
  jete: boolean;
}

const gapX = (a: KeySpot, b: KeySpot) => Math.max(0, a.x1 - b.x2, b.x1 - a.x2);

/**
 * Donne une touche à chaque prise et à chaque vire, dans l'ordre de la montée : la touche choisie
 * n'est prise par aucun voisin déjà servi, et à défaut c'est celle dont le plus proche voisin est le
 * plus loin. Tirage à part de celui de la voie : la géométrie ne bouge pas.
 */
export function assignKeys(seed: number, spots: readonly KeySpot[]): HoldKey[] {
  const rng = createRng(seed ^ KEY_SALT);
  const order = spots.map((_, i) => i).sort((a, b) => spots[a].y - spots[b].y || a - b);
  const keys: HoldKey[] = new Array(spots.length);
  const served: number[] = [];

  for (const i of order) {
    const spot = spots[i];
    if (spot.jete) {
      keys[i] = JETE_KEY;
      continue;
    }
    const nearest = new Map<GripKey, number>();
    for (let j = served.length - 1; j >= 0; j--) {
      const other = spots[served[j]];
      const dy = spot.y - other.y;
      if (dy * dy > CONFLICT_R2) break;
      const dx = gapX(spot, other);
      const d2 = dx * dx + dy * dy;
      const key = keys[served[j]] as GripKey;
      if (d2 <= CONFLICT_R2 && d2 < (nearest.get(key) ?? Infinity)) nearest.set(key, d2);
    }
    const free = GRIP_KEYS.filter(key => !nearest.has(key));
    const pool = free.length > 0 ? free : [GRIP_KEYS.reduce((best, key) => (nearest.get(key)! > nearest.get(best)! ? key : best))];
    keys[i] = pool[Math.floor(rng() * pool.length)];
    served.push(i);
  }
  return keys;
}
