import { PIXELS_PER_METER, STEP_SECONDS, WIND } from './constants';
import { stepsToMs } from './run-time';
import { createClimber, stepClimber, type ClimbEvent, type Climber, type PlayerInput } from './climber';
import type { Level } from './level';
import { isWindy, windAt } from './wind';

export interface World {
  level: Level;
  climber: Climber;
  steps: number;
  reachedSummit: boolean;
  events: ClimbEvent[];
}

/** Le monde ne dépend que du niveau et de la suite d'entrées : le serveur rejoue la course à l'identique. */
export function createWorld(level: Level): World {
  return { level, climber: createClimber(level), steps: 0, reachedSummit: false, events: [] };
}

export function cloneWorld(world: World): World {
  const climber = world.climber;
  return {
    level: world.level,
    climber: {
      ...climber,
      move: climber.move && { ...climber.move, target: { ...climber.move.target } },
      air: climber.air && { ...climber.air },
    },
    steps: world.steps,
    reachedSummit: world.reachedSummit,
    events: [],
  };
}

export function gustAccel(world: World): number {
  if (!isWindy(world.level, world.climber.y)) return 0;
  return windAt(world.level, world.steps).gust * WIND.accel;
}

export function stepWorld(world: World, input: PlayerInput): void {
  if (world.reachedSummit) return;
  stepClimber(world.climber, input, world.level, { gustAccel: gustAccel(world) }, STEP_SECONDS, world.events);
  world.steps++;
  if (world.climber.mode === 'summit') world.reachedSummit = true;
}

export const metersClimbed = (y: number) => Math.max(0, Math.round(y / PIXELS_PER_METER));

/** Le temps classé : le chrono moins ce que les combos ont rapporté. */
export const rankedSteps = (world: World) => world.steps - world.climber.bonusSteps;

export const rankedMs = (world: World) => stepsToMs(rankedSteps(world));
