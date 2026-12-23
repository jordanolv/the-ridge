import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_FORMAT, DEFAULT_REWARDS } from '../kickoff.rules';
import { kickoffHarness } from '../testing/kickoff-fakes';
import type { KickoffAnnouncement } from '../kickoff.ports';
import { kickoffAnnouncement } from './kickoff.views';

test('chaque annonce se construit, mène à l’Activity et ne donne aucun score avant la remise des prix', async () => {
  const harness = kickoffHarness();
  await harness.lifecycle.launch({ startsAt: '2026-12-26T19:00:00.000Z', ...DEFAULT_FORMAT, bracketSize: 8, rewards: DEFAULT_REWARDS });
  await harness.player.saveProfile({ id: '1', displayName: 'Un' }, { stats: { shooting: 6, aerial: 6, demo: 6, defense: 6, speed: 6 }, car: { body: 'fennec', primary: '#38bdf8', accent: '#f8fafc', decal: 'none' } });
  await harness.player.register({ id: '1', displayName: 'Un' }, 'join');

  const render = async (kind: KickoffAnnouncement) => JSON.stringify(kickoffAnnouncement(kind, (await harness.editions.latest())!).toJSON());
  assert.match(await render('open'), /activity:open:rocket-league\?section=kickoff/);
  await harness.lifecycle.forceNext();
  await harness.lifecycle.forceNext();
  const round = await render('round');
  assert.match(round, /Swiss · tour 1/);
  assert.doesNotMatch(round, /\d+\s*[–-]\s*\d+/);
  for (let i = 0; i < 10; i++) await harness.lifecycle.forceNext();
  assert.match(await render('awards'), /Champion/);
  assert.doesNotMatch(await render('cancelled'), /activity:open/);
});
