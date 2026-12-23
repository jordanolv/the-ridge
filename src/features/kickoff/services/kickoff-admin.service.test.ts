import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_REWARDS } from '../kickoff.rules';
import { defaultSettings, kickoffHarness } from '../testing/kickoff-fakes';
import { KickoffAdminService, parseSettingsPatch } from './kickoff-admin.service';

const service = (harness: ReturnType<typeof kickoffHarness>) =>
  new KickoffAdminService({ editions: harness.editions, settings: harness.settings, lifecycle: harness.lifecycle, now: () => new Date('2026-12-24T10:00:00Z') });

const launch = { startsAt: '2026-12-26T19:00:00.000Z', bracketSize: 16, roundHour: 21, rewards: DEFAULT_REWARDS };

test('lancement : date future, taille, heure et plafonds de récompenses vérifiés', async () => {
  const admin = service(kickoffHarness());
  assert.deepEqual(await admin.launch({ ...launch, startsAt: '2026-12-01T00:00:00Z' }), { ok: false, error: 'La clôture des inscriptions doit être une date future.' });
  assert.equal((await admin.launch({ ...launch, bracketSize: 12 })).ok, false);
  assert.equal((await admin.launch({ ...launch, roundHour: 24 })).ok, false);
  assert.equal((await admin.launch({ ...launch, rewards: { champion: 60, finalist: 0, semifinalist: 0 } })).ok, false);
  assert.equal((await admin.launch({ ...launch, rewards: { champion: 50, finalist: 50, semifinalist: 30 } })).ok, false);
  const ok = await admin.launch(launch);
  assert.ok(ok.ok && ok.edition.status === 'registration' && ok.edition.bracketSize === 16);
});

test('les réglages du dernier lancement deviennent les valeurs par défaut', async () => {
  const harness = kickoffHarness();
  await service(harness).launch({ ...launch, bracketSize: 32, roundHour: 20 });
  const view = await service(harness).view();
  assert.equal(view.settings.defaults.bracketSize, 32);
  assert.equal(view.settings.defaults.roundHour, 20);
  assert.equal(view.current!.rounds.length, 0);
});

test('réglages : salon d’annonce et récurrence validés, récurrence désactivée par défaut', () => {
  const current = defaultSettings();
  assert.equal(current.recurrence.enabled, false);
  assert.equal(parseSettingsPatch({ announceChannelId: 'pas-un-id' }, current), null);
  assert.equal(parseSettingsPatch({ recurrence: { registrationDays: 0 } }, current), null);
  assert.equal(parseSettingsPatch({ recurrence: { enabled: 'oui' } }, current), null);
  const next = parseSettingsPatch({ announceChannelId: '123456789012345678', recurrence: { enabled: true } }, current)!;
  assert.equal(next.announceChannelId, '123456789012345678');
  assert.equal(next.recurrence.enabled, true);
  assert.equal(next.recurrence.registrationDays, current.recurrence.registrationDays);
});

test('forcer l’étape suivante fait avancer l’édition, l’historique garde le champion', async () => {
  const harness = kickoffHarness();
  const admin = service(harness);
  await admin.launch({ ...launch, bracketSize: 8 });
  await harness.player.saveProfile({ id: '1', displayName: 'Un' }, { stats: { shooting: 6, aerial: 6, demo: 6, defense: 6, speed: 6 }, car: { body: 'fennec', primary: '#38bdf8', accent: '#f8fafc', decal: 'none' } });
  await harness.player.register({ id: '1', displayName: 'Un' }, 'join');
  const steps = [];
  for (let i = 0; i < 5; i++) steps.push(await admin.forceNext());
  assert.deepEqual(steps, ['draw', 'round', 'round', 'round', 'awards']);
  const view = await admin.view();
  assert.equal(view.current, null);
  assert.equal(view.history.length, 1);
  assert.ok(view.history[0].champion);
});
