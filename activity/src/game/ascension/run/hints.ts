import type { Climber } from '../../../../../src/features/ascension/game/climber';
import { HOLD_DRAIN, STAMINA } from '../../../../../src/features/ascension/game/constants';
import { JETE_KEY } from '../../../../../src/features/ascension/game/keys';
import type { Level } from '../../../../../src/features/ascension/game/level';
import { reachTargets } from '../../../../../src/features/ascension/game/reach';

export type Hint = 'jete' | 'rest' | 'tired' | null;

export function hintFor(level: Level, climber: Climber): Hint {
  if (climber.mode !== 'hang') return null;
  const hold = level.holds[climber.hold];
  if (climber.stamina < 28) return HOLD_DRAIN[hold.kind] < 0 ? 'rest' : 'tired';
  const targets = reachTargets(level, climber);
  const jete = targets.find(target => target.key === JETE_KEY);
  if (jete && targets.every(target => target.y <= jete.y)) return climber.stamina >= STAMINA.dynoCost ? 'jete' : 'tired';
  return null;
}

const HINT_TEXT: Record<Exclude<Hint, null>, string> = {
  jete: 'Prise trop haute pour le bras : Espace pour un jeté',
  rest: 'Souffle bas : reste sur cette grosse prise pour récupérer',
  tired: 'Souffle bas : rejoins une grosse prise ou une vire',
};

export const hintText = (hint: Exclude<Hint, null>, touch: boolean) => (hint === 'jete' && touch ? 'Prise trop haute pour le bras : bouton Jeté' : HINT_TEXT[hint]);
