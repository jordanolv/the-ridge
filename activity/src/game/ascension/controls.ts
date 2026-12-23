import type { PlayerInput } from '../../../../src/features/ascension/game/climber';
import type { HoldKey } from '../../../../src/features/ascension/game/keys';
import { layoutFromKey, type KeyboardLayout } from './keyboard-layout';

/** Codes physiques : ZQSD sur AZERTY et WASD sur QWERTY tombent sur les mêmes touches ; les flèches en doublent la croix. */
const KEY_CODES: Record<string, HoldKey> = {
  KeyW: 'KeyW',
  KeyA: 'KeyA',
  KeyS: 'KeyS',
  KeyD: 'KeyD',
  Space: 'Space',
  ArrowUp: 'KeyW',
  ArrowLeft: 'KeyA',
  ArrowDown: 'KeyS',
  ArrowRight: 'KeyD',
};

const PAUSE_KEYS = new Set(['Escape', 'KeyP']);
const MAX_PENDING = 2;

/**
 * Les frappes attendent leur pas de simulation, une par pas. La même touche n'est jamais rendue
 * deux pas de suite : le serveur refuse un journal où une touche dure plus d'un pas.
 */
export class PressQueue {
  private pending: HoldKey[] = [];
  private last: HoldKey | null = null;

  push(key: HoldKey): void {
    if (this.pending.length < MAX_PENDING) this.pending.push(key);
  }

  read(): PlayerInput {
    const next = this.pending[0] ?? null;
    if (next === null || next === this.last) {
      this.last = null;
      return { press: null };
    }
    this.pending.shift();
    this.last = next;
    return { press: next };
  }

  clear(): void {
    this.pending = [];
    this.last = null;
  }
}

export class Controls {
  readonly presses = new PressQueue();

  read(): PlayerInput {
    return this.presses.read();
  }

  release(): void {
    this.presses.clear();
  }

  /** Hors course, Espace et les flèches restent aux boutons des menus. */
  bindKeyboard(onPause: () => void, isRunning: () => boolean, onLayout: (layout: KeyboardLayout) => void): () => void {
    const keydown = (event: KeyboardEvent) => {
      const key = KEY_CODES[event.code];
      if (key) {
        if (!isRunning()) return;
        event.preventDefault();
        const layout = layoutFromKey(event.code, event.key);
        if (layout) onLayout(layout);
        if (!event.repeat) this.presses.push(key);
      } else if (PAUSE_KEYS.has(event.code)) {
        event.preventDefault();
        onPause();
      }
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }
}
