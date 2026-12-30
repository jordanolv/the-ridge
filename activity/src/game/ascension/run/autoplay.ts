import { NO_INPUT, type PlayerInput } from '../../../../../src/features/ascension/game/climber';
import { inputOf } from '../../../../../src/features/ascension/game/input-log';
import type { Level } from '../../../../../src/features/ascension/game/level';

export type AutoplayScript = () => PlayerInput;

/** `import.meta.env.DEV` vaut `false` au build : le pilote automatique n'entre pas dans le bundle livré. */
const loadAutopilot = import.meta.env.DEV ? () => import('../../../../../src/features/ascension/game/autopilot') : null;

export const autoplayAvailable = loadAutopilot !== null;

export async function loadAutoplayScript(level: Level): Promise<AutoplayScript | null> {
  if (!loadAutopilot) return null;
  const runs = (await loadAutopilot()).findAscent(level);
  if (!runs) return null;
  let index = 0;
  let used = 0;
  return () => {
    while (index < runs.length && used >= runs[index].steps) {
      index++;
      used = 0;
    }
    if (index >= runs.length) return NO_INPUT;
    used++;
    return inputOf(runs[index].mask);
  };
}
