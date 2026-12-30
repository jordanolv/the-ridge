import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ChannelRenameQueue, ChannelRenameRateLimited } from './channel-rename-queue';

const MIN = 60_000;
const CHANNEL = 'hub';

function harness(options: { rename?: (name: string) => Promise<void> } = {}) {
  let now = 0;
  let timers: { at: number; run: () => void; cancelled: boolean }[] = [];
  const renames: { at: number; name: string }[] = [];
  const errors: unknown[] = [];
  const queue = new ChannelRenameQueue({
    now: () => now,
    schedule: (run, delay) => {
      const timer = { at: now + delay, run, cancelled: false };
      timers.push(timer);
      return () => {
        timer.cancelled = true;
      };
    },
    rename: async (_channelId, name) => {
      renames.push({ at: now, name });
      await options.rename?.(name);
    },
    onError: (_channelId, error) => errors.push(error),
  });

  const drain = async () => {
    for (let i = 0; i < 5; i++) await queue.settled(CHANNEL);
  };

  const advance = async (ms: number) => {
    const target = now + ms;
    for (;;) {
      const next = timers.filter(t => !t.cancelled && t.at <= target).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      now = next.at;
      timers = timers.filter(t => t !== next);
      next.run();
      await drain();
    }
    now = target;
  };

  return { queue, renames, errors, drain, advance, pendingTimers: () => timers.filter(t => !t.cancelled).length };
}

const renamesWithin = (renames: { at: number }[], at: number) => renames.filter(r => r.at > at - 10 * MIN && r.at <= at).length;

test('progression : au plus un renommage toutes les 10 min, toujours avec le dernier état', async () => {
  const h = harness();
  h.queue.request(CHANNEL, 'bingo-1-sur-100', { urgent: true });
  await h.drain();
  assert.deepEqual(h.renames, [{ at: 0, name: 'bingo-1-sur-100' }]);

  for (let n = 2; n <= 20; n++) {
    await h.advance(30_000);
    h.queue.request(CHANNEL, `bingo-${n}-sur-100`);
  }
  await h.advance(MIN);
  assert.deepEqual(h.renames.map(r => [r.at, r.name]), [
    [0, 'bingo-1-sur-100'],
    [10 * MIN, 'bingo-20-sur-100'],
  ]);
});

test('une place reste toujours libre : le changement de jeu part tout de suite après une progression', async () => {
  const h = harness();
  h.queue.request(CHANNEL, 'bingo-1-sur-100', { urgent: true });
  await h.drain();
  for (let minute = 1; minute <= 17; minute++) {
    await h.advance(MIN);
    h.queue.request(CHANNEL, `bingo-${minute + 1}-sur-100`);
  }
  assert.deepEqual(h.renames.map(r => r.at), [0, 10 * MIN]);
  h.queue.request(CHANNEL, 'énigme-à-12h', { urgent: true });
  await h.drain();
  assert.deepEqual(h.renames.at(-1), { at: 17 * MIN, name: 'énigme-à-12h' });
});

test('jamais plus de 2 renommages sur 10 min glissantes, même avec des changements de jeu en rafale', async () => {
  const h = harness();
  for (let minute = 0; minute < 120; minute++) {
    h.queue.request(CHANNEL, `jeu-${Math.floor(minute / 7)}-etat-${minute}`, { urgent: minute % 7 === 0 });
    await h.drain();
    await h.advance(MIN);
  }
  for (const { at } of h.renames) assert.ok(renamesWithin(h.renames, at) <= 2, `trop de renommages autour de ${at / MIN} min`);
  assert.deepEqual(
    h.renames.map(r => r.at / MIN),
    Array.from({ length: 18 }, (_, i) => i * 7),
    'chaque changement de jeu est appliqué à la minute même',
  );
});

test('deux changements de jeu rapprochés : le second attend qu’une place se libère', async () => {
  const h = harness();
  h.queue.request(CHANNEL, 'a', { urgent: true });
  await h.drain();
  await h.advance(MIN);
  h.queue.request(CHANNEL, 'b', { urgent: true });
  await h.drain();
  await h.advance(MIN);
  h.queue.request(CHANNEL, 'c', { urgent: true });
  await h.drain();
  assert.deepEqual(h.renames.map(r => r.name), ['a', 'b']);
  await h.advance(8 * MIN);
  assert.deepEqual(h.renames.map(r => [r.at, r.name]).at(-1), [10 * MIN, 'c']);
});

test('l’urgence est conservée si l’état change encore avant l’envoi', async () => {
  let release!: () => void;
  const h = harness({ rename: name => (name === 'a' ? new Promise<void>(resolve => (release = resolve)) : Promise.resolve()) });
  h.queue.request(CHANNEL, 'a', { urgent: true });
  h.queue.request(CHANNEL, 'juste-prix-0-joueur', { urgent: true });
  h.queue.request(CHANNEL, 'juste-prix-1-joueur');
  release();
  await h.drain();
  assert.deepEqual(h.renames.map(r => r.name), ['a', 'juste-prix-1-joueur']);
});

test('aucun renommage si le nom voulu est déjà celui du salon, et l’attente est annulée', async () => {
  const h = harness();
  h.queue.request(CHANNEL, '🕹️・jeux', { current: '🕹️・jeux' });
  await h.drain();
  assert.equal(h.renames.length, 0);

  h.queue.request(CHANNEL, 'bingo-1-sur-100', { urgent: true });
  await h.drain();
  await h.advance(MIN);
  h.queue.request(CHANNEL, 'bingo-2-sur-100');
  assert.equal(h.pendingTimers(), 1);
  h.queue.request(CHANNEL, 'bingo-1-sur-100');
  assert.equal(h.pendingTimers(), 0);
  await h.advance(20 * MIN);
  assert.deepEqual(h.renames.map(r => r.name), ['bingo-1-sur-100']);
});

test('429 : repli silencieux, réessai après le délai de Discord avec l’état le plus récent', async () => {
  let limited = true;
  const h = harness({
    rename: async () => {
      if (limited) {
        limited = false;
        throw new ChannelRenameRateLimited(7 * MIN);
      }
    },
  });
  h.queue.request(CHANNEL, 'bingo-1-sur-100', { urgent: true });
  await h.drain();
  assert.equal(h.errors.length, 0);
  assert.equal(h.queue.pendingName(CHANNEL), 'bingo-1-sur-100');

  await h.advance(2 * MIN);
  h.queue.request(CHANNEL, 'jeux', { urgent: true });
  await h.drain();
  assert.equal(h.renames.length, 1, 'bloqué tant que Discord le demande, même pour un changement de jeu');

  await h.advance(5 * MIN);
  assert.deepEqual(h.renames.map(r => [r.at, r.name]), [
    [0, 'bingo-1-sur-100'],
    [7 * MIN, 'jeux'],
  ]);
});

test('403 : signalé une seule fois, plus d’essai pendant 1 h même aux changements de jeu, reprise sur demande', async () => {
  let allowed = false;
  const h = harness({
    rename: async () => {
      if (!allowed) throw new Error('Missing Permissions');
    },
  });
  h.queue.request(CHANNEL, 'a', { urgent: true });
  await h.drain();
  for (let minute = 1; minute < 60; minute++) {
    await h.advance(MIN);
    h.queue.request(CHANNEL, `jeu-${minute}`, { urgent: minute % 10 === 0 });
    await h.drain();
  }
  assert.equal(h.renames.length, 1);
  await h.advance(MIN);
  assert.equal(h.renames.length, 2, 'un essai par heure');
  assert.equal(h.errors.length, 1, 'un seul avertissement tant que ça échoue');

  allowed = true;
  h.queue.retryFailed(CHANNEL);
  await h.drain();
  assert.deepEqual(h.renames.at(-1)?.name, 'jeu-59');

  allowed = false;
  await h.advance(10 * MIN);
  h.queue.request(CHANNEL, 'b', { urgent: true });
  await h.drain();
  assert.equal(h.errors.length, 2, 'nouvel avertissement si la permission est retirée de nouveau');
});

test('les salons sont limités indépendamment', async () => {
  const h = harness();
  h.queue.request('a', 'x', { urgent: true });
  h.queue.request('b', 'x', { urgent: true });
  await h.queue.settled('a');
  await h.queue.settled('b');
  h.queue.request('a', 'y');
  h.queue.request('b', 'y', { urgent: true });
  await h.queue.settled('b');
  assert.deepEqual(h.renames.map(r => r.name), ['x', 'x', 'y']);
});

test('un renommage en cours n’est jamais doublé, la demande suivante attend son tour', async () => {
  let release!: () => void;
  const h = harness({ rename: name => (name === 'lent' ? new Promise<void>(resolve => (release = resolve)) : Promise.resolve()) });
  h.queue.request(CHANNEL, 'lent', { urgent: true });
  h.queue.request(CHANNEL, 'lent', { urgent: true });
  h.queue.request(CHANNEL, 'suivant', { urgent: true });
  assert.equal(h.renames.length, 1);
  assert.equal(h.queue.upcomingName(CHANNEL), 'suivant');
  release();
  await h.drain();
  assert.deepEqual(h.renames.map(r => r.name), ['lent', 'suivant']);
});
