import { BODY, COMBO, HOLD_DRAIN, JETE, REACH, SLIP, STAMINA, WALL_MARGIN } from './constants';
import { JETE_KEY, type HoldKey } from './keys';
import { featureAt, type Ledge, type Level } from './level';
import { comboBonusSteps, comboTier, comboWindowSteps, drainFactor, slipCost } from './pace';
import { targetForKey, walkSteps, type ReachTarget } from './reach';

/** Une touche frappée pendant ce pas, null sinon : maintenir une touche ne compte qu'une fois. */
export interface PlayerInput {
  press: HoldKey | null;
}

export const NO_INPUT: PlayerInput = { press: null };

export type ClimberMode = 'stand' | 'hang' | 'move' | 'air' | 'caught' | 'summit';

export type ClimbEvent = 'grab' | 'mantle' | 'dyno' | 'slip' | 'combo' | 'land' | 'exhausted' | 'whipper' | 'respawn' | 'relay' | 'summit';

export interface Move {
  fromX: number;
  fromY: number;
  target: ReachTarget;
  walkSteps: number;
  step: number;
  steps: number;
  jete: boolean;
}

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
  move: Move | null;
  air: { apexY: number } | null;
  caughtStep: number;
  falls: number;
  /** Pas restants pendant lesquels la main glisse et ne répond plus. */
  slipSteps: number;
  /** Pas passés accroché ou debout depuis la dernière arrivée : mesure la vitesse d'enchaînement. */
  settledSteps: number;
  queued: HoldKey | null;
  combo: number;
  bestCombo: number;
  bonusSteps: number;
  slips: number;
}

export interface Weather {
  gustAccel: number;
}

const STAND_HANDS = REACH.standingHands;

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
    move: null,
    air: null,
    caughtStep: 0,
    falls: 0,
    slipSteps: 0,
    settledSteps: 0,
    queued: null,
    combo: 0,
    bestCombo: 0,
    bonusSteps: 0,
    slips: 0,
  };
}

const clampStamina = (value: number) => Math.max(0, Math.min(STAMINA.max, value));

export function gripDrain(level: Level, climber: Climber, gusting: boolean): number {
  const hold = level.holds[climber.hold];
  if (!hold) return 0;
  let drain = HOLD_DRAIN[hold.kind];
  if (drain > 0) {
    if (featureAt(level, 'overhang', climber.x, climber.y)) drain *= STAMINA.overhangMultiplier;
    if (featureAt(level, 'chimney', climber.x, climber.y)) drain *= STAMINA.chimneyMultiplier;
    if (gusting) drain *= STAMINA.gustMultiplier;
    drain *= drainFactor(level, climber.y);
  } else if (featureAt(level, 'overhang', climber.x, climber.y)) {
    drain *= 0.5;
  }
  return drain;
}

function arrive(climber: Climber): void {
  climber.vx = 0;
  climber.vy = 0;
  climber.air = null;
  climber.move = null;
  climber.settledSteps = 0;
  climber.slipSteps = 0;
}

function standOn(climber: Climber, level: Level, ledge: Ledge, events: ClimbEvent[]): void {
  climber.mode = ledge.summit ? 'summit' : 'stand';
  climber.ledge = ledge.id;
  climber.hold = -1;
  climber.y = ledge.y + STAND_HANDS;
  climber.x = Math.max(ledge.x1 + 4, Math.min(ledge.x2 - 4, climber.x));
  arrive(climber);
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
  arrive(climber);
}

function fall(climber: Climber, events: ClimbEvent[]): void {
  climber.air = { apexY: climber.y };
  climber.mode = 'air';
  climber.vx = 0;
  climber.vy = 0;
  climber.hold = -1;
  climber.ledge = -1;
  climber.move = null;
  climber.queued = null;
  climber.slipSteps = 0;
  climber.combo = 0;
  events.push('exhausted');
}

function respawn(climber: Climber, level: Level, events: ClimbEvent[]): void {
  const ledge = level.ledges[climber.checkpoint];
  climber.stamina = Math.max(climber.stamina, STAMINA.respawnFloor);
  climber.caughtStep = 0;
  standOn(climber, level, ledge, events);
  events.push('respawn');
}

function slip(climber: Climber, level: Level, events: ClimbEvent[]): void {
  climber.slipSteps = SLIP.steps;
  climber.combo = 0;
  climber.slips++;
  if (climber.mode === 'hang') climber.stamina = clampStamina(climber.stamina - slipCost(level, climber.y));
  events.push('slip');
}

function countCombo(climber: Climber, level: Level, events: ClimbEvent[]): void {
  const tierBefore = comboTier(climber.combo);
  climber.combo = climber.settledSteps <= comboWindowSteps(level, climber.y) ? climber.combo + 1 : 1;
  climber.bestCombo = Math.max(climber.bestCombo, climber.combo);
  climber.bonusSteps += comboBonusSteps(climber.combo);
  if (comboTier(climber.combo) > tierBefore) events.push('combo');
}

function startMove(climber: Climber, target: ReachTarget, jete: boolean): void {
  const walk = walkSteps(climber.x, target.walkX);
  climber.move = {
    fromX: climber.x,
    fromY: climber.y,
    target,
    walkSteps: walk,
    step: 0,
    steps: walk + (jete ? JETE.steps : REACH.moveBaseSteps + Math.floor(target.d2 * REACH.moveStepsPerPx2)),
    jete,
  };
  climber.mode = 'move';
  if (target.x !== climber.x) climber.facing = target.x > climber.x ? 1 : -1;
  climber.stamina = clampStamina(climber.stamina - (jete ? STAMINA.dynoCost : STAMINA.moveCost));
}

/** Un jeté sans le souffle pour le tenter ne fait rien : ce n'est pas une erreur de touche. */
function press(climber: Climber, level: Level, key: HoldKey, events: ClimbEvent[]): void {
  const target = targetForKey(level, climber, key);
  if (!target) {
    slip(climber, level, events);
    return;
  }
  const jete = key === JETE_KEY;
  if (jete && climber.stamina < STAMINA.dynoCost) return;
  countCombo(climber, level, events);
  startMove(climber, target, jete);
  if (jete) events.push('dyno');
}

function advanceMove(climber: Climber, level: Level, events: ClimbEvent[]): void {
  const move = climber.move!;
  move.step++;
  const { target } = move;
  if (move.step <= move.walkSteps) {
    climber.x = move.fromX + (target.walkX - move.fromX) * (move.step / move.walkSteps);
  } else {
    const t = (move.step - move.walkSteps) / (move.steps - move.walkSteps);
    climber.x = target.walkX + (target.x - target.walkX) * t;
    climber.y = move.fromY + (target.y - move.fromY) * t;
  }
  if (move.step < move.steps) return;
  if (target.kind === 'hold') {
    grab(climber, level, target.id);
    events.push('grab');
  } else {
    standOn(climber, level, level.ledges[target.id], events);
    events.push('mantle');
  }
}

function settle(climber: Climber, level: Level, key: HoldKey | null, events: ClimbEvent[]): void {
  if (climber.slipSteps > 0) {
    climber.slipSteps--;
    return;
  }
  if (key) press(climber, level, key, events);
  else climber.settledSteps++;
}

export function stepClimber(climber: Climber, input: PlayerInput, level: Level, weather: Weather, dt: number, events: ClimbEvent[]): void {
  const gusting = weather.gustAccel !== 0;

  switch (climber.mode) {
    case 'summit':
      return;

    case 'caught':
      climber.caughtStep++;
      if (climber.caughtStep >= BODY.caughtSteps) respawn(climber, level, events);
      return;

    case 'stand':
      climber.stamina = clampStamina(climber.stamina + STAMINA.ledgeRegenPerSecond * dt);
      settle(climber, level, input.press, events);
      return;

    case 'hang':
      climber.stamina = clampStamina(climber.stamina - gripDrain(level, climber, gusting) * dt);
      if (climber.stamina <= 0) {
        fall(climber, events);
        return;
      }
      settle(climber, level, input.press, events);
      return;

    case 'move': {
      const move = climber.move!;
      climber.stamina = clampStamina(climber.stamina - gripDrain(level, climber, gusting) * dt);
      if (climber.stamina <= 0 && climber.hold >= 0) {
        fall(climber, events);
        return;
      }
      if (input.press && move.steps - move.step <= COMBO.bufferSteps) climber.queued = input.press;
      advanceMove(climber, level, events);
      if (climber.mode !== 'move' && climber.queued) {
        const queued = climber.queued;
        climber.queued = null;
        if (climber.mode === 'hang' || climber.mode === 'stand') press(climber, level, queued, events);
      }
      return;
    }

    case 'air': {
      const air = climber.air!;
      climber.vy = Math.max(-BODY.maxFall, climber.vy - BODY.gravity * dt);
      climber.vx += weather.gustAccel * dt;
      const feetBefore = climber.y - STAND_HANDS;
      climber.x += climber.vx * dt;
      climber.y += climber.vy * dt;
      if (climber.x < WALL_MARGIN || climber.x > level.width - WALL_MARGIN) {
        climber.x = Math.max(WALL_MARGIN, Math.min(level.width - WALL_MARGIN, climber.x));
        climber.vx = 0;
      }
      const ledge = landingLedge(level, climber.x, feetBefore, climber.y - STAND_HANDS);
      if (ledge) {
        standOn(climber, level, ledge, events);
        events.push('land');
        return;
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

function landingLedge(level: Level, x: number, fromFeet: number, toFeet: number): Ledge | null {
  for (const ledge of level.ledges) {
    if (ledge.y <= fromFeet && ledge.y >= toFeet && x >= ledge.x1 && x <= ledge.x2) return ledge;
  }
  return null;
}
