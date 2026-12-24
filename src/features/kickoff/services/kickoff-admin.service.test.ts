import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CHANNEL_SETTINGS, DEFAULT_FORMAT, DEFAULT_REWARDS, withChannelDefaults } from '../kickoff.rules';
import { defaultSettings, kickoffHarness } from '../testing/kickoff-fakes';
import { KickoffAdminService, parseSettingsPatch } from './kickoff-admin.service';

const service = (harness: ReturnType<typeof kickoffHarness>) =>
  new KickoffAdminService({ editions: harness.editions, channels: harness.channels, settings: harness.settings, lifecycle: harness.lifecycle, now: () => new Date('2026-12-24T10:00:00Z') });

const launch = { startsAt: '2026-12-26T19:00:00.000Z', ...DEFAULT_FORMAT, rewards: DEFAULT_REWARDS };

test('lancement : date future, taille, heures, séries et plafonds de récompenses vérifiés', async () => {
  const admin = service(kickoffHarness());
  assert.deepEqual(await admin.launch({ ...launch, startsAt: '2026-12-01T00:00:00Z' }), { ok: false, error: 'La clôture des inscriptions doit être une date future.' });
  assert.equal((await admin.launch({ ...launch, bracketSize: 12 })).ok, false);
  assert.equal((await admin.launch({ ...launch, bracketSize: 32 })).ok, false);
  for (const matchHours of [[], [24], [18, 18], [9, 12, 15, 18, 21], '18']) assert.equal((await admin.launch({ ...launch, matchHours })).ok, false);
  assert.equal((await admin.launch({ ...launch, swissBestOf: 7 })).ok, false);
  assert.equal((await admin.launch({ ...launch, grandFinalReset: 'oui' })).ok, false);
  assert.equal((await admin.launch({ ...launch, rewards: { champion: 60, finalist: 0, semifinalist: 0 } })).ok, false);
  assert.equal((await admin.launch({ ...launch, rewards: { champion: 50, finalist: 50, semifinalist: 30 } })).ok, false);
  const ok = await admin.launch(launch);
  assert.ok(ok.ok && ok.edition.status === 'registration' && ok.edition.config.bracketSize === 16);
});

test('les réglages du dernier lancement deviennent les valeurs par défaut', async () => {
  const harness = kickoffHarness();
  await service(harness).launch({ ...launch, bracketSize: 8, matchHours: [21, 14, 17], swissBestOf: 5, grandFinalReset: false });
  const view = await service(harness).view();
  assert.equal(view.settings.defaults.bracketSize, 8);
  assert.deepEqual(view.settings.defaults.matchHours, [14, 17, 21]);
  assert.equal(view.settings.defaults.swissBestOf, 5);
  assert.equal(view.settings.defaults.grandFinalReset, false);
  assert.equal(view.current!.schedule.length, 0);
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
  const steps = [await admin.forceNext()];
  assert.deepEqual(
    (await admin.view()).current!.schedule.map(step => step.name),
    ['Swiss · tour 1', 'Swiss · tour 2', 'Swiss · tour 3', 'Swiss · tour 4', 'Swiss · tour 5', 'Demies upper', 'Finale upper + Lower · tour 1', 'Finale lower', 'Grande finale', 'Reset éventuel'],
  );
  for (let i = 0; i < 11; i++) steps.push(await admin.forceNext());
  assert.deepEqual(steps, ['draw', ...Array(10).fill('round'), 'awards']);
  const view = await admin.view();
  assert.equal(view.current, null);
  assert.equal(view.history.length, 1);
  assert.ok(view.history[0].champion);
});

test('réglages du salon du tournoi : catégories en snowflake ou vides, suppression parmi les durées proposées', () => {
  const current = defaultSettings();
  const category = '123456789012345678';
  const next = parseSettingsPatch({ channel: { enabled: false, categoryId: category, archiveCategoryId: null, deleteAfterDays: 7 } }, current);
  assert.deepEqual(next?.channel, { enabled: false, categoryId: category, archiveCategoryId: null, deleteAfterDays: 7 });
  assert.deepEqual(parseSettingsPatch({ channel: { deleteAfterDays: 14 } }, current)?.channel, { ...current.channel, deleteAfterDays: 14 });
  for (const channel of [null, 'oui', { enabled: 'oui' }, { categoryId: 'jeux' }, { deleteAfterDays: 5 }, { deleteAfterDays: -1 }]) {
    assert.equal(parseSettingsPatch({ channel }, current), null);
  }
});

test('réglages enregistrés sans salon du tournoi : salon dédié activé par défaut, valeurs invalides écartées', () => {
  assert.deepEqual(withChannelDefaults(undefined), DEFAULT_CHANNEL_SETTINGS);
  assert.deepEqual(withChannelDefaults({ enabled: false, categoryId: 'x', deleteAfterDays: 2 }), { ...DEFAULT_CHANNEL_SETTINGS, enabled: false });
});

test('la vue admin indique où se suit l’édition en cours', async () => {
  const harness = kickoffHarness();
  await service(harness).launch(launch);
  assert.equal((await service(harness).view()).current?.channel, null);
  const edition = (await harness.editions.active())!;
  await harness.channels.create({ editionId: edition.id, mode: 'dedicated', channelId: '123456789012345678', tracker: null, posted: [], fallbackReason: null, archiveAttempts: 0, lostAt: null, archivedAt: null, deletedAt: null, createdAt: new Date() });
  assert.deepEqual((await service(harness).view()).current?.channel, { status: 'dedicated', channelId: '123456789012345678', reason: null });
});
