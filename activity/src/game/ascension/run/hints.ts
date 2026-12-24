import type { Climber } from '../../../../../src/features/ascension/game/climber';
import { JETE_KEY } from '../../../../../src/features/ascension/game/keys';
import type { Level } from '../../../../../src/features/ascension/game/level';
import { reachTargets } from '../../../../../src/features/ascension/game/reach';

export type Hint = 'jete' | null;

export function hintFor(level: Level, climber: Climber): Hint {
  if (climber.mode !== 'hang') return null;
  const targets = reachTargets(level, climber);
  const jete = targets.find(target => target.key === JETE_KEY);
  return jete && targets.every(target => target.y <= jete.y) ? 'jete' : null;
}

export const hintText = (touch: boolean) => (touch ? 'Prise trop haute pour le bras : bouton Jeté' : 'Prise trop haute pour le bras : Espace pour un jeté');
