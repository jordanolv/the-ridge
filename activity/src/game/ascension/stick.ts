import type { PlayerInput } from '../../../../src/features/ascension/game/climber';

export type StickDirection = Pick<PlayerInput, 'left' | 'right' | 'up' | 'down'>;

export const IDLE_STICK: StickDirection = { left: false, right: false, up: false, down: false };

/** Il faut pousser plus loin pour enclencher une direction que pour la garder : un pouce qui tremble près d'un seuil ne la fait plus clignoter. */
export const STICK_THRESHOLDS = {
  horizontal: { press: 20, hold: 11 },
  vertical: { press: 28, hold: 16 },
};

const axis = (held: boolean, value: number, { press, hold }: { press: number; hold: number }) => value > (held ? hold : press);

export function stickDirection(previous: StickDirection, dx: number, dy: number): StickDirection {
  const { horizontal, vertical } = STICK_THRESHOLDS;
  return {
    left: axis(previous.left, -dx, horizontal),
    right: axis(previous.right, dx, horizontal),
    up: axis(previous.up, -dy, vertical),
    down: axis(previous.down, dy, vertical),
  };
}
