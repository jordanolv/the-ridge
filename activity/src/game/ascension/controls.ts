import { NO_INPUT, type PlayerInput } from '../../../../src/features/ascension/game/climber';

type Action = keyof PlayerInput;

/** Codes physiques : ZQSD sur AZERTY et WASD sur QWERTY tombent sur les mêmes touches. */
const KEY_ACTIONS: Record<string, Action> = {
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  Space: 'jump',
  KeyK: 'jump',
};

const PAUSE_KEYS = new Set(['Escape', 'KeyP']);

export class Controls {
  readonly keyboard: PlayerInput = { ...NO_INPUT };
  readonly touch: PlayerInput = { ...NO_INPUT };

  read(): PlayerInput {
    return {
      left: this.keyboard.left || this.touch.left,
      right: this.keyboard.right || this.touch.right,
      up: this.keyboard.up || this.touch.up,
      down: this.keyboard.down || this.touch.down,
      jump: this.keyboard.jump || this.touch.jump,
    };
  }

  release(): void {
    Object.assign(this.keyboard, NO_INPUT);
    Object.assign(this.touch, NO_INPUT);
  }

  /** Hors course, Espace et les flèches restent aux boutons des menus. */
  bindKeyboard(onPause: () => void, isRunning: () => boolean): () => void {
    const press = (event: KeyboardEvent, down: boolean) => {
      const action = KEY_ACTIONS[event.code];
      if (action) {
        if (!isRunning()) return;
        event.preventDefault();
        this.keyboard[action] = down;
      } else if (down && PAUSE_KEYS.has(event.code)) {
        event.preventDefault();
        onPause();
      }
    };
    const keydown = (event: KeyboardEvent) => press(event, true);
    const keyup = (event: KeyboardEvent) => press(event, false);
    window.addEventListener('keydown', keydown);
    window.addEventListener('keyup', keyup);
    return () => {
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('keyup', keyup);
    };
  }
}
