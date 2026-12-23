import { HAZARDS, PLAYER_SIZE } from './constants';
import { overlaps, type Rect } from './geometry';
import { zoneAt, type Level } from './level';
import { knockBack, playerBox, type Player, type Side } from './player';
import { between, type Rng } from './rng';

export interface FallingRock {
  id: number;
  x: number;
  y: number;
  r: number;
  vy: number;
  warning: number;
}

export interface WindState {
  phase: 'calm' | 'warning' | 'gust';
  timer: number;
  dir: Side;
}

export interface AvalancheState {
  phase: 'idle' | 'warning' | 'falling';
  timer: number;
  lane: number;
  front: number;
  hit: boolean;
}

export interface HazardState {
  rocks: FallingRock[];
  nextRockIn: number;
  nextRockId: number;
  wind: WindState;
  avalanche: AvalancheState;
}

export type HazardEvent =
  | { kind: 'rock-hit' | 'rock-shatter'; x: number; y: number }
  | { kind: 'avalanche-hit' | 'avalanche-warning'; x: number; y: number }
  | { kind: 'gust-warning'; dir: Side };

const WIND_ACCEL = 950;
const ROCK_SPAWN_ABOVE = 250;
const ROCK_DESPAWN_BELOW = 700;

export function createHazards(): HazardState {
  return {
    rocks: [],
    nextRockIn: 1.5,
    nextRockId: 0,
    wind: { phase: 'calm', timer: 2, dir: 1 },
    avalanche: { phase: 'idle', timer: 2.5, lane: 0, front: 0, hit: false },
  };
}

export function windForce(state: HazardState, level: Level, player: Player): { windAccel: number; windy: boolean } {
  const gusting = state.wind.phase === 'gust' && zoneAt(level, player.y).kind === 'ridge';
  if (!gusting) return { windAccel: 0, windy: false };
  return { windAccel: player.mode === 'cling' ? 0 : state.wind.dir * WIND_ACCEL, windy: true };
}

export function avalancheSlab(state: HazardState, level: Level): Rect | null {
  const { avalanche } = state;
  if (avalanche.phase !== 'falling') return null;
  const lane = level.avalancheLanes[avalanche.lane];
  return { x: lane.x, y: avalanche.front - HAZARDS.avalancheThickness, w: lane.w, h: HAZARDS.avalancheThickness };
}

function stepWind(wind: WindState, rng: Rng, dt: number, events: HazardEvent[], inZone: boolean): void {
  wind.timer -= dt;
  if (wind.timer > 0) return;
  if (wind.phase === 'calm') {
    wind.phase = 'warning';
    wind.timer = HAZARDS.windWarningSeconds;
    wind.dir = rng() < 0.5 ? -1 : 1;
    if (inZone) events.push({ kind: 'gust-warning', dir: wind.dir });
  } else if (wind.phase === 'warning') {
    wind.phase = 'gust';
    wind.timer = between(rng, 1.3, 2.3);
  } else {
    wind.phase = 'calm';
    wind.timer = between(rng, 1.6, 3.2);
  }
}

function stepRocks(state: HazardState, level: Level, player: Player, rng: Rng, dt: number, events: HazardEvent[], inZone: boolean): void {
  state.nextRockIn -= dt;
  if (inZone && state.nextRockIn <= 0) {
    const aimed = rng() < 0.45;
    const x = aimed ? player.x + PLAYER_SIZE.w / 2 + between(rng, -70, 70) : between(rng, 20, level.width - 20);
    state.rocks.push({ id: state.nextRockId++, x, y: player.y - ROCK_SPAWN_ABOVE, r: between(rng, 7, 12), vy: 0, warning: HAZARDS.rockWarningSeconds });
    state.nextRockIn = between(rng, 0.9, 1.8);
  }

  const box = playerBox(player);
  state.rocks = state.rocks.filter(rock => {
    if (rock.warning > 0) {
      rock.warning -= dt;
      return true;
    }
    rock.vy = Math.min(HAZARDS.rockMaxFall, rock.vy + HAZARDS.rockGravity * dt);
    rock.y += rock.vy * dt;
    const hitbox = { x: rock.x - rock.r, y: rock.y - rock.r, w: rock.r * 2, h: rock.r * 2 };
    if (player.stun === 0 && overlaps(hitbox, box)) {
      knockBack(player, { vx: Math.sign(box.x + box.w / 2 - rock.x || 1) * 170, vy: 140, stun: HAZARDS.rockStunSeconds });
      events.push({ kind: 'rock-hit', x: rock.x, y: rock.y });
      return false;
    }
    if (level.blocks.some(block => overlaps(hitbox, block))) {
      events.push({ kind: 'rock-shatter', x: rock.x, y: rock.y });
      return false;
    }
    return rock.y < player.y + ROCK_DESPAWN_BELOW;
  });
}

function nearestLane(level: Level, player: Player): number {
  const center = player.x + PLAYER_SIZE.w / 2;
  let best = 0;
  level.avalancheLanes.forEach((lane, i) => {
    const distance = Math.abs(lane.x + lane.w / 2 - center);
    const bestDistance = Math.abs(level.avalancheLanes[best].x + level.avalancheLanes[best].w / 2 - center);
    if (distance < bestDistance) best = i;
  });
  return best;
}

function stepAvalanche(state: HazardState, level: Level, player: Player, rng: Rng, dt: number, events: HazardEvent[], inZone: boolean): void {
  const avalanche = state.avalanche;
  const couloir = level.zones.find(zone => zone.kind === 'couloir')!;

  if (avalanche.phase === 'falling') {
    avalanche.front += HAZARDS.avalancheSpeed * dt;
    const slab = avalancheSlab(state, level)!;
    if (!avalanche.hit && player.stun === 0 && overlaps(slab, playerBox(player))) {
      avalanche.hit = true;
      knockBack(player, { vx: 0, vy: 420, stun: HAZARDS.avalancheStunSeconds });
      events.push({ kind: 'avalanche-hit', x: player.x, y: player.y });
    }
    if (slab.y > couloir.bottom) {
      avalanche.phase = 'idle';
      avalanche.timer = between(rng, 2.5, 4.5);
    }
    return;
  }

  avalanche.timer -= dt;
  if (avalanche.timer > 0) return;
  if (avalanche.phase === 'idle') {
    if (!inZone) {
      avalanche.timer = 0.5;
      return;
    }
    avalanche.phase = 'warning';
    avalanche.timer = HAZARDS.avalancheWarningSeconds;
    avalanche.lane = rng() < 0.6 ? nearestLane(level, player) : Math.floor(rng() * level.avalancheLanes.length);
    const lane = level.avalancheLanes[avalanche.lane];
    events.push({ kind: 'avalanche-warning', x: lane.x + lane.w / 2, y: player.y });
  } else {
    avalanche.phase = 'falling';
    avalanche.front = Math.max(couloir.top, player.y - 420);
    avalanche.hit = false;
  }
}

export function stepHazards(state: HazardState, level: Level, player: Player, rng: Rng, dt: number, events: HazardEvent[]): void {
  const zone = zoneAt(level, player.y).kind;
  stepWind(state.wind, rng, dt, events, zone === 'ridge');
  stepRocks(state, level, player, rng, dt, events, zone === 'cliff');
  stepAvalanche(state, level, player, rng, dt, events, zone === 'couloir');
}
