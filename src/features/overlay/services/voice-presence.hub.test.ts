import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { VoicePresence } from '../overlay.types';
import { VoicePresenceHub } from './voice-presence.hub';

const presence = (...names: string[]): VoicePresence => ({
  total: names.length,
  channels: names.length ? [{ id: 'c', name: 'Chill', members: names.map(name => ({ id: name, name, avatarUrl: '' })) }] : [],
  updatedAt: new Date().toISOString(),
});

const settle = () => new Promise(resolve => setTimeout(resolve, 30));

function hubReading(initial: VoicePresence) {
  let state = initial;
  let reads = 0;
  const hub = new VoicePresenceHub(() => { reads++; return state; }, 10);
  return { hub, set: (next: VoicePresence) => { state = next; }, reads: () => reads };
}

test('regroupe une rafale d\'événements en une seule diffusion', async () => {
  const { hub, set } = hubReading(presence('Joon'));
  const received: number[] = [];
  hub.subscribe(p => received.push(p.total));

  set(presence('Joon', 'Nox'));
  hub.changed();
  hub.changed();
  hub.changed();
  await settle();

  assert.deepEqual(received, [2]);
});

test('une lecture pendant le regroupement ne masque pas le changement aux abonnés', async () => {
  const { hub, set } = hubReading(presence('Joon'));
  const received: number[] = [];
  hub.subscribe(p => received.push(p.total));

  set(presence('Joon', 'Nox'));
  hub.changed();
  assert.equal(hub.current().total, 2);
  await settle();

  assert.deepEqual(received, [2]);
});

test('ne diffuse rien quand la présence n\'a pas changé', async () => {
  const { hub } = hubReading(presence('Joon'));
  let calls = 0;
  hub.subscribe(() => calls++);
  hub.changed();
  await settle();
  assert.equal(calls, 0);
});

test('sans abonné, un changement ne relit même pas Discord', async () => {
  const { hub, reads } = hubReading(presence());
  hub.changed();
  await settle();
  assert.equal(reads(), 0);
});

test('le désabonnement arrête la diffusion', async () => {
  const { hub, set } = hubReading(presence());
  let calls = 0;
  const unsubscribe = hub.subscribe(() => calls++);
  const other = hub.subscribe(() => {});
  unsubscribe();
  set(presence('Max'));
  hub.changed();
  await settle();
  assert.equal(calls, 0);
  assert.equal(hub.subscriberCount, 1);
  other();
});
