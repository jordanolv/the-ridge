import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HUB_ACTIVITY_CHANGED } from '../../../shared/games/games-hub-signal';
import { watchGamesProgram } from './refuge-scene.watcher';

test('un jeu du midi qui démarre ou finit rafraîchit le Topo', () => {
  const listeners = new Map<string, () => void>();
  let triggers = 0;
  watchGamesProgram({ on: (event: string, handler: () => void) => void listeners.set(event, handler) } as never, { trigger: async () => void triggers++ });
  listeners.get(HUB_ACTIVITY_CHANGED)!();
  assert.equal(triggers, 1);
});
