import { PIXELS_PER_METER, STEP_SECONDS } from './constants';
import { createHazards, stepHazards, windForce, type HazardEvent, type HazardState } from './hazards';
import type { Level } from './level';
import { createPlayer, stepPlayer, type Player, type PlayerInput } from './player';
import { createRng, type Rng } from './rng';

export interface World {
  level: Level;
  player: Player;
  hazards: HazardState;
  rng: Rng;
  steps: number;
  reachedSummit: boolean;
  events: HazardEvent[];
}

/**
 * Le monde est entièrement déterminé par la graine et la suite d'entrées : rejouer les
 * mêmes entrées redonne la même ascension (base des futurs fantômes et d'un contrôle serveur).
 */
export function createWorld(level: Level): World {
  return {
    level,
    player: createPlayer(level.spawn.x, level.spawn.y),
    hazards: createHazards(),
    rng: createRng(level.seed ^ 0x9e3779b9),
    steps: 0,
    reachedSummit: false,
    events: [],
  };
}

export function stepWorld(world: World, input: PlayerInput, dt = STEP_SECONDS): void {
  if (world.reachedSummit) return;
  const { level, player } = world;
  const wind = windForce(world.hazards, level, player);
  stepPlayer(player, input, { blocks: level.blocks, width: level.width, ...wind }, dt);
  stepHazards(world.hazards, level, player, world.rng, dt, world.events);
  world.steps++;
  if (player.mode === 'ground' && player.support === level.summit) world.reachedSummit = true;
}

export function altitudeMeters(level: Level, y: number): number {
  return Math.max(0, Math.round((level.spawn.y - y) / PIXELS_PER_METER));
}
