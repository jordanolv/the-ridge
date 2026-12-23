import { inputOf, type InputRun } from './input-log';
import type { Level } from './level';
import { createWorld, stepWorld } from './world';

/** Rejoue une course pas à pas : le moteur n'utilise que des opérations IEEE exactes, le résultat est le même sur tous les moteurs JS. */
export function replayRun(level: Level, runs: InputRun[]): { reachedSummit: boolean; steps: number } {
  const world = createWorld(level);
  for (const run of runs) {
    const input = inputOf(run.mask);
    for (let i = 0; i < run.steps; i++) {
      stepWorld(world, input);
      world.events.length = 0;
      if (world.reachedSummit) return { reachedSummit: true, steps: world.steps };
    }
  }
  return { reachedSummit: false, steps: world.steps };
}
