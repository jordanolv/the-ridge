import { COMBO, JETE, REACH, SLIP } from './constants';
import { JETE_KEY, type HoldKey } from './keys';
import type { Ledge, Level } from './level';
import { comboBonusSteps, comboTier, comboWindowSteps, slipPenaltySteps } from './pace';
import { targetForKey, walkSteps, type ReachTarget } from './reach';

/** Une touche frappée pendant ce pas, null sinon : maintenir une touche ne compte qu'une fois. */
export interface PlayerInput {
  press: HoldKey | null;
}

export const NO_INPUT: PlayerInput = { press: null };

export type ClimberMode = 'stand' | 'hang' | 'move' | 'summit';

export type ClimbEvent = 'grab' | 'mantle' | 'dyno' | 'slip' | 'combo' | 'relay' | 'summit';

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
  hold: number;
  ledge: number;
  /** Dernier relais atteint : la corde y est mousquetonnée. */
  checkpoint: number;
  facing: -1 | 1;
  move: Move | null;
  /** Pas restants pendant lesquels la main glisse et ne répond plus. */
  slipSteps: number;
  /** Pas passés accroché ou debout depuis la dernière arrivée : mesure la vitesse d'enchaînement. */
  settledSteps: number;
  queued: HoldKey | null;
  combo: number;
  bestCombo: number;
  bonusSteps: number;
  slips: number;
  /** Pas ajoutés au chrono par les glissades. */
  penaltySteps: number;
}

export interface Weather {
  gusting: boolean;
}

const STAND_HANDS = REACH.standingHands;

export function createClimber(level: Level): Climber {
  const ground = level.ledges[0];
  const firstHold = level.holds[0];
  return {
    mode: 'stand',
    x: firstHold ? Math.max(ground.x1 + 4, Math.min(ground.x2 - 4, firstHold.x)) : level.width / 2,
    y: ground.y + STAND_HANDS,
    hold: -1,
    ledge: ground.id,
    checkpoint: ground.id,
    facing: 1,
    move: null,
    slipSteps: 0,
    settledSteps: 0,
    queued: null,
    combo: 0,
    bestCombo: 0,
    bonusSteps: 0,
    slips: 0,
    penaltySteps: 0,
  };
}

function arrive(climber: Climber): void {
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

function slip(climber: Climber, level: Level, weather: Weather, events: ClimbEvent[]): void {
  climber.slipSteps = SLIP.steps;
  climber.combo = 0;
  climber.slips++;
  climber.penaltySteps += slipPenaltySteps(level, climber.y, weather.gusting);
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
}

function press(climber: Climber, level: Level, key: HoldKey, weather: Weather, events: ClimbEvent[]): void {
  const target = targetForKey(level, climber, key);
  if (!target) {
    slip(climber, level, weather, events);
    return;
  }
  const jete = key === JETE_KEY;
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

function settle(climber: Climber, level: Level, key: HoldKey | null, weather: Weather, events: ClimbEvent[]): void {
  if (climber.slipSteps > 0) {
    climber.slipSteps--;
    return;
  }
  if (key) press(climber, level, key, weather, events);
  else climber.settledSteps++;
}

export function stepClimber(climber: Climber, input: PlayerInput, level: Level, weather: Weather, events: ClimbEvent[]): void {
  switch (climber.mode) {
    case 'summit':
      return;

    case 'stand':
    case 'hang':
      settle(climber, level, input.press, weather, events);
      return;

    case 'move': {
      const move = climber.move!;
      if (input.press && move.steps - move.step <= COMBO.bufferSteps) climber.queued = input.press;
      advanceMove(climber, level, events);
      if (climber.mode !== 'move' && climber.queued) {
        const queued = climber.queued;
        climber.queued = null;
        if (climber.mode === 'hang' || climber.mode === 'stand') press(climber, level, queued, weather, events);
      }
      return;
    }
  }
}
