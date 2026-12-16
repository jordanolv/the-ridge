import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RlPlayerData } from './rl-player-data';
import { FakePrimePlayers } from '../testing/rl-rank-fakes';

function data(prime: FakePrimePlayers, clock: { ms: number }, waits: number[]) {
  return new RlPlayerData({
    prime,
    now: () => new Date(clock.ms),
    sleep: async (ms) => { waits.push(ms); clock.ms += ms; },
  });
}

test('les appels Prime sont espacés et les lots découpés par 100', async () => {
  const prime = new FakePrimePlayers();
  const ids = Array.from({ length: 150 }, (_, i) => `acc-${i}`);
  for (const id of ids) prime.player(id, id, 30, 1, 1);
  const clock = { ms: Date.UTC(2026, 11, 14) };
  const waits: number[] = [];
  const ranks = await data(prime, clock, waits).ranksFor(ids);
  assert.equal(ranks.size, 150);
  assert.deepEqual(prime.calls, ['skills:100', 'skills:50']);
  assert.deepEqual(waits, [400]);
});

test('un relevé complet demande les victoires et les MVP de chacun, une stat en échec reste inconnue', async () => {
  const prime = new FakePrimePlayers();
  prime.player('acc-a', 'A', 30, 12, 3);
  const clock = { ms: Date.UTC(2026, 11, 14) };
  const source = data(prime, clock, []);
  const snapshots = await source.snapshots(['acc-a', 'acc-unknown']);
  assert.deepEqual([...snapshots.keys()], ['acc-a']);
  await assert.rejects(source.snapshots(['acc-a', 'acc-unknown'], { strict: true }), /acc-unknown/);
  assert.equal(snapshots.get('acc-a')?.wins, 12);
  assert.equal(snapshots.get('acc-a')?.mvps, 3);
  prime.failWith = new Error('Prime HS');
  assert.deepEqual(await source.totalsFor('acc-b'), { wins: null, mvps: null });
});
