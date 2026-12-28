import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HUB_ACTIVITY_CHANGED } from '../../../shared/games/games-hub-signal';
import { movesCampfire, watchGamesProgram } from './refuge-scene.watcher';

test('seuls les arrivées, départs et changements de salon d’un humain touchent la Veillée', () => {
  assert.equal(movesCampfire({ bot: false, fromChannelId: null, toChannelId: 'v1' }), true);
  assert.equal(movesCampfire({ bot: false, fromChannelId: 'v1', toChannelId: null }), true);
  assert.equal(movesCampfire({ bot: false, fromChannelId: 'v1', toChannelId: 'v2' }), true);
  assert.equal(movesCampfire({ bot: false, fromChannelId: 'v1', toChannelId: 'v1' }), false, 'micro coupé, caméra, stream');
  assert.equal(movesCampfire({ bot: true, fromChannelId: null, toChannelId: 'v1' }), false);
});

test('un jeu du midi qui démarre ou finit rafraîchit le Topo', () => {
  const listeners = new Map<string, () => void>();
  let triggers = 0;
  watchGamesProgram({ on: (event: string, handler: () => void) => void listeners.set(event, handler) } as never, { trigger: async () => void triggers++ });
  listeners.get(HUB_ACTIVITY_CHANGED)!();
  assert.equal(triggers, 1);
});
