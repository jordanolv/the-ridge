import type { Climber } from '../../../../../src/features/ascension/game/climber';
import { HOLD_DRAIN, REACH, STAMINA } from '../../../../../src/features/ascension/game/constants';
import { firstHoldAbove, type Level } from '../../../../../src/features/ascension/game/level';
import { reachTarget } from '../../../../../src/features/ascension/game/reach';

export type Hint = 'dyno' | 'rest' | 'tired' | null;

const DYNO_RANGE = 135;

/** Conseil contextuel : une prise trop loin pour le bras, ou le souffle qui manque. */
export function hintFor(level: Level, climber: Climber): Hint {
  if (climber.mode !== 'hang') return null;
  const hold = level.holds[climber.hold];
  if (climber.stamina < 28) return HOLD_DRAIN[hold.kind] < 0 ? 'rest' : 'tired';
  if (reachTarget(level, climber.x, climber.y, 0, 1, climber.hold, -1)) return null;
  if (reachTarget(level, climber.x, climber.y, -1, 1, climber.hold, -1) || reachTarget(level, climber.x, climber.y, 1, 1, climber.hold, -1)) return null;
  const { holds } = level;
  for (let i = firstHoldAbove(holds, climber.y + REACH.radius); i < holds.length && holds[i].y <= climber.y + DYNO_RANGE; i++) {
    if (Math.abs(holds[i].x - climber.x) < 40) return climber.stamina >= STAMINA.dynoCost ? 'dyno' : 'tired';
  }
  return null;
}

export const HINT_TEXT: Record<Exclude<Hint, null>, string> = {
  dyno: 'Trop loin pour le bras : saute (Espace / SAUT) pour un jeté',
  rest: 'Souffle bas : reste sur cette grosse prise pour récupérer',
  tired: 'Souffle bas : rejoins une grosse prise ou une vire',
};
