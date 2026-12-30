import { inputOf, type InputRun } from './input-log';
import type { Level } from './level';
import { createWorld, stepWorld, type World } from './world';

export interface Replay {
  reachedSummit: boolean;
  steps: number;
  bonusSteps: number;
  penaltySteps: number;
}

const replayOf = (world: World): Replay => ({
  reachedSummit: world.reachedSummit,
  steps: world.steps,
  bonusSteps: world.climber.bonusSteps,
  penaltySteps: world.climber.penaltySteps,
});

/** Rejoue une course pas à pas : le moteur n'utilise que des opérations IEEE exactes, le résultat est le même sur tous les moteurs JS. */
export function replayRun(level: Level, runs: InputRun[]): Replay {
  const world = createWorld(level);
  for (const run of runs) {
    const input = inputOf(run.mask);
    for (let i = 0; i < run.steps; i++) {
      stepWorld(world, input);
      world.events.length = 0;
      if (world.reachedSummit) return replayOf(world);
    }
  }
  return replayOf(world);
}
