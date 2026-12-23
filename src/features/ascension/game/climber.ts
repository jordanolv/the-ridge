import { BODY, HOLD_DRAIN, REACH, STAMINA, WALL_MARGIN } from './constants';
import { featureAt, type Ledge, type Level } from './level';
import { catchHold, reachTarget, type ReachTarget } from './reach';

export interface PlayerInput {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  jump: boolean;
}

export const NO_INPUT: PlayerInput = { left: false, right: false, up: false, down: false, jump: false };

export type ClimberMode = 'stand' | 'hang' | 'move' | 'air' | 'caught' | 'summit';

export type ClimbEvent = 'grab' | 'mantle' | 'dyno' | 'hop' | 'land' | 'drop' | 'exhausted' | 'whipper' | 'respawn' | 'relay' | 'summit';

/**
 * (x, y) est toujours le point de prise des mains ; debout, les pieds sont `REACH.standingHands`
 * plus bas. y monte.
 */
export interface Climber {
  mode: ClimberMode;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hold: number;
  ledge: number;
  checkpoint: number;
  stamina: number;
  facing: -1 | 1;
  jumpHeld: boolean;
  move: { fromX: number; fromY: number; target: ReachTarget; step: number; steps: number } | null;
  air: { steps: number; catchDelay: number; canCatch: boolean; apexY: number; leftHold: number } | null;
  caughtStep: number;
  falls: number;
}

export interface Weather {
  gustAccel: number;
}

const STAND_HANDS = REACH.standingHands;
const DIAGONAL_DYNO = { x: 280, y: 500 };
const SIDE_DYNO = { x: BODY.dynoSideSpeed, y: 240 };

export function createClimber(level: Level): Climber {
  const ground = level.ledges[0];
  const firstHold = level.holds[0];
  return {
    mode: 'stand',
    x: firstHold ? Math.max(ground.x1 + 4, Math.min(ground.x2 - 4, firstHold.x)) : level.width / 2,
    y: ground.y + STAND_HANDS,
    vx: 0,
    vy: 0,
    hold: -1,
    ledge: ground.id,
    checkpoint: ground.id,
    stamina: STAMINA.max,
    facing: 1,
    jumpHeld: false,
    move: null,
    air: null,
    caughtStep: 0,
    falls: 0,
  };
}

const clampStamina = (value: number) => Math.max(0, Math.min(STAMINA.max, value));

/** Effort par seconde à la prise actuelle : surplomb et rafale l'aggravent, une cheminée le soulage. */
export function gripDrain(level: Level, climber: Climber, gusting: boolean): number {
  const hold = level.holds[climber.hold];
  if (!hold) return 0;
  let drain = HOLD_DRAIN[hold.kind];
  if (drain > 0) {
    if (featureAt(level, 'overhang', climber.x, climber.y)) drain *= STAMINA.overhangMultiplier;
    if (featureAt(level, 'chimney', climber.x, climber.y)) drain *= STAMINA.chimneyMultiplier;
    if (gusting) drain *= STAMINA.gustMultiplier;
  } else if (featureAt(level, 'overhang', climber.x, climber.y)) {
    drain *= 0.5;
  }
  return drain;
}

function standOn(climber: Climber, level: Level, ledge: Ledge, events: ClimbEvent[]): void {
  climber.mode = ledge.summit ? 'summit' : 'stand';
  climber.ledge = ledge.id;
  climber.hold = -1;
  climber.y = ledge.y + STAND_HANDS;
  climber.x = Math.max(ledge.x1 + 4, Math.min(ledge.x2 - 4, climber.x));
  climber.vx = 0;
  climber.vy = 0;
  climber.air = null;
  climber.move = null;
  if (ledge.summit) {
    events.push('summit');
    return;
  }
  if (ledge.relay > level.ledges[climber.checkpoint].relay) {
    climber.checkpoint = ledge.id;
    events.push('relay');
  }
}

function grab(climber: Climber, level: Level, holdId: number): void {
  const hold = level.holds[holdId];
  climber.mode = 'hang';
  climber.hold = holdId;
  climber.ledge = -1;
  climber.x = hold.x;
  climber.y = hold.y;
  climber.vx = 0;
  climber.vy = 0;
  climber.air = null;
  climber.move = null;
}

function launch(climber: Climber, vx: number, vy: number, catchDelay: number, canCatch: boolean): void {
  climber.air = { steps: 0, catchDelay, canCatch, apexY: climber.y, leftHold: climber.hold };
  climber.mode = 'air';
  climber.vx = vx;
  climber.vy = vy;
  climber.hold = -1;
  climber.ledge = -1;
  climber.move = null;
}

function dynoVelocity(dx: number, dy: number): { vx: number; vy: number } {
  if (dx === 0) return { vx: 0, vy: BODY.dynoSpeed };
  if (dy > 0) return { vx: dx * DIAGONAL_DYNO.x, vy: DIAGONAL_DYNO.y };
  return { vx: dx * SIDE_DYNO.x, vy: SIDE_DYNO.y };
}

function startMove(climber: Climber, target: ReachTarget): void {
  climber.mode = 'move';
  climber.move = { fromX: climber.x, fromY: climber.y, target, step: 0, steps: REACH.moveBaseSteps + Math.floor(target.d2 * REACH.moveStepsPerPx2) };
  climber.stamina = clampStamina(climber.stamina - STAMINA.moveCost);
}

function respawn(climber: Climber, level: Level, events: ClimbEvent[]): void {
  const ledge = level.ledges[climber.checkpoint];
  climber.stamina = Math.max(climber.stamina, STAMINA.respawnFloor);
  climber.caughtStep = 0;
  standOn(climber, level, ledge, events);
  events.push('respawn');
}

function landingLedge(level: Level, x: number, fromFeet: number, toFeet: number): Ledge | null {
  for (const ledge of level.ledges) {
    if (ledge.y <= fromFeet && ledge.y >= toFeet && x >= ledge.x1 && x <= ledge.x2) return ledge;
  }
  return null;
}

export function stepClimber(climber: Climber, input: PlayerInput, level: Level, weather: Weather, dt: number, events: ClimbEvent[]): void {
  const dx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const dy = (input.up ? 1 : 0) - (input.down ? 1 : 0);
  const jumpPressed = input.jump && !climber.jumpHeld;
  climber.jumpHeld = input.jump;
  if (dx !== 0) climber.facing = dx as -1 | 1;
  const gusting = weather.gustAccel !== 0;

  switch (climber.mode) {
    case 'summit':
      return;

    case 'caught':
      climber.caughtStep++;
      if (climber.caughtStep >= BODY.caughtSteps) respawn(climber, level, events);
      return;

    case 'stand': {
      const ledge = level.ledges[climber.ledge];
      climber.stamina = clampStamina(climber.stamina + STAMINA.ledgeRegenPerSecond * dt);
      if (jumpPressed) {
        launch(climber, dx * BODY.hopSideSpeed, BODY.hopSpeed, BODY.catchDelaySteps, climber.stamina > 0);
        events.push('hop');
        return;
      }
      if (dy > 0) {
        const target = reachTarget(level, climber.x, climber.y, dx, 1, -1, ledge.id);
        if (target) {
          startMove(climber, target);
          return;
        }
      }
      if (dx !== 0) climber.x = Math.max(ledge.x1 + 4, Math.min(ledge.x2 - 4, climber.x + dx * BODY.walkSpeed * dt));
      return;
    }

    case 'hang': {
      climber.stamina = clampStamina(climber.stamina - gripDrain(level, climber, gusting) * dt);
      if (climber.stamina <= 0) {
        launch(climber, 0, 0, 0, false);
        events.push('exhausted');
        return;
      }
      if (jumpPressed) {
        if (dy < 0 && dx === 0) {
          launch(climber, 0, 0, BODY.dropCatchDelaySteps, true);
          events.push('drop');
        } else if (climber.stamina >= STAMINA.dynoCost) {
          const { vx, vy } = dynoVelocity(dx, dy);
          climber.stamina -= STAMINA.dynoCost;
          launch(climber, vx, vy, BODY.catchDelaySteps, true);
          events.push('dyno');
        }
        return;
      }
      if (dx !== 0 || dy !== 0) {
        const target = reachTarget(level, climber.x, climber.y, dx, dy, climber.hold, -1);
        if (target) startMove(climber, target);
      }
      return;
    }

    case 'move': {
      const move = climber.move!;
      climber.stamina = clampStamina(climber.stamina - gripDrain(level, climber, gusting) * dt);
      if (climber.stamina <= 0 && climber.hold >= 0) {
        launch(climber, 0, 0, 0, false);
        events.push('exhausted');
        return;
      }
      move.step++;
      const t = move.step / move.steps;
      climber.x = move.fromX + (move.target.x - move.fromX) * t;
      climber.y = move.fromY + (move.target.y - move.fromY) * t;
      if (move.step < move.steps) return;
      if (move.target.kind === 'hold') {
        grab(climber, level, move.target.id);
        events.push('grab');
      } else {
        standOn(climber, level, level.ledges[move.target.id], events);
        events.push('mantle');
      }
      return;
    }

    case 'air': {
      const air = climber.air!;
      air.steps++;
      climber.vy = Math.max(-BODY.maxFall, climber.vy - BODY.gravity * dt);
      climber.vx += weather.gustAccel * dt;
      const feetBefore = climber.y - STAND_HANDS;
      climber.x += climber.vx * dt;
      climber.y += climber.vy * dt;
      if (climber.x < WALL_MARGIN || climber.x > level.width - WALL_MARGIN) {
        climber.x = Math.max(WALL_MARGIN, Math.min(level.width - WALL_MARGIN, climber.x));
        climber.vx = 0;
      }
      if (climber.y > air.apexY) air.apexY = climber.y;

      if (climber.vy <= 0) {
        const ledge = landingLedge(level, climber.x, feetBefore, climber.y - STAND_HANDS);
        if (ledge) {
          standOn(climber, level, ledge, events);
          events.push('land');
          return;
        }
      }
      if (air.canCatch && air.steps >= air.catchDelay && !input.down) {
        const hold = catchHold(level, climber.x, climber.y, BODY.catchRadius, air.steps < air.catchDelay * 3 ? air.leftHold : -1);
        if (hold >= 0) {
          grab(climber, level, hold);
          events.push('grab');
          return;
        }
      }
      if (air.apexY - climber.y > BODY.whipperDistance) {
        climber.mode = 'caught';
        climber.caughtStep = 0;
        climber.falls++;
        events.push('whipper');
      }
      return;
    }
  }
}
