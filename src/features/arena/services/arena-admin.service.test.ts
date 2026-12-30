import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CHANNEL_SETTINGS, withChannelDefaults } from '../arena.rules';
import { FORMAT_PRESETS } from '../formats/format.rules';
import { rocketLeague } from '../modules/rocket-league/rocket-league.module';
import { ARCHETYPES, DEFAULT_CAR } from '../modules/rocket-league/rocket-league.rules';
import { arenaHarness, defaultSettings, disciplineHarness, kickoffLaunch } from '../testing/arena-fakes';
import { duelDiscipline } from '../testing/duel.module';
import { ArenaAdminService, parseSettingsPatch } from './arena-admin.service';

const service = <Profile, Settings>(harness: Pick<ReturnType<typeof disciplineHarness<Profile, Settings>>, 'discipline' | 'editions' | 'channels' | 'channelCleanup' | 'settings' | 'lifecycle'>) =>
  new ArenaAdminService<Profile, Settings>({
    discipline: harness.discipline,
    editions: harness.editions,
    channels: harness.channels,
    channelCleanup: harness.channelCleanup,
    settings: harness.settings,
    lifecycle: harness.lifecycle,
    now: () => new Date('2026-12-24T10:00:00Z'),
  });

const launch = kickoffLaunch({ startsAt: '2026-12-26T19:00:00.000Z' });
const preset = (id: string) => FORMAT_PRESETS.find(candidate => candidate.id === id)!.format;

test('lancement : date future, taille, heures, format, réglages du module et plafonds de récompenses vérifiés', async () => {
  const admin = service(arenaHarness());
  assert.deepEqual(await admin.launch({ ...launch, startsAt: '2026-12-01T00:00:00Z' }), { ok: false, error: 'La clôture des inscriptions doit être une date future.' });
  for (const size of [3, 33, 12.5, '16']) assert.equal((await admin.launch({ ...launch, size })).ok, false);
  for (const matchHours of [[], [24], [18, 18], [9, 12, 15, 18, 21], '18']) assert.equal((await admin.launch({ ...launch, matchHours })).ok, false);
  assert.equal((await admin.launch({ ...launch, format: { phases: [{ kind: 'swiss', wins: 3, qualifiers: 8, bestOf: 4 }], tiebreaks: [] } })).ok, false);
  assert.equal((await admin.launch({ ...launch, format: { phases: [{ kind: 'double-elimination', bestOf: 5, grandFinalReset: 'oui' }], tiebreaks: [] } })).ok, false);
  assert.deepEqual(await admin.launch({ ...launch, settings: { gameSeconds: 200 } }), { ok: false, error: rocketLeague.settingsError });
  assert.equal((await admin.launch({ ...launch, rewards: { champion: 60, finalist: 0, semifinalist: 0 } })).ok, false);
  assert.equal((await admin.launch({ ...launch, rewards: { champion: 50, finalist: 50, semifinalist: 30 } })).ok, false);
  const ok = await admin.launch(launch);
  assert.ok(ok.ok);
  assert.equal(ok.edition.status, 'registration');
  assert.equal(ok.edition.size, 16);
  assert.equal(ok.edition.formatSummary, 'Phase suisse en BO3 (3 victoires qualifient, 3 défaites éliminent), puis double élimination en BO5 pour les 8 qualifiés, grande finale avec reset.');
  assert.deepEqual(ok.edition.settingsSummary, ['Manches de 2 min 30, prolongation en plus']);
});

test('les tailles hors puissance de 2 et les formats composés se lancent', async () => {
  const admin = service(arenaHarness());
  const ok = await admin.launch({ ...launch, size: 12, format: preset('groups-double') });
  assert.equal(ok.ok, true);
});

test('les réglages du dernier lancement deviennent les valeurs par défaut', async () => {
  const harness = arenaHarness();
  const format = kickoffLaunch({ startsAt: launch.startsAt, bracketSize: 8, swissBestOf: 5, grandFinalReset: false }).format;
  await service(harness).launch({ ...launch, size: 8, format, matchHours: [21, 14, 17], settings: { gameSeconds: 300 } });
  const view = await service(harness).view();
  assert.equal(view.settings.defaults.size, 8);
  assert.deepEqual(view.settings.defaults.matchHours, [14, 17, 21]);
  assert.deepEqual(view.settings.defaults.format, format);
  assert.deepEqual(view.settings.defaults.settings, { gameSeconds: 300 });
  assert.equal(view.current!.schedule.length, 0);
  assert.equal(view.discipline.id, 'rocket-league');
  assert.equal(view.discipline.name, 'Rocket League');
});

test('réglages : salon d’annonce et récurrence validés, récurrence désactivée par défaut', () => {
  const current = defaultSettings(rocketLeague);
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
  const harness = arenaHarness();
  const admin = service(harness);
  await admin.launch({ ...launch, size: 8, format: kickoffLaunch({ startsAt: launch.startsAt, bracketSize: 8 }).format });
  await harness.player.saveProfile({ id: '1', displayName: 'Un' }, { stats: ARCHETYPES[0].stats, car: DEFAULT_CAR });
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

test('une autre discipline se pilote avec le même service et ses propres réglages', async () => {
  const harness = disciplineHarness({ discipline: duelDiscipline });
  const admin = service(harness);
  const view = await admin.view();
  assert.equal(view.discipline.id, 'duel');
  assert.deepEqual(view.discipline.settingFields.map(field => field.key), ['throws']);
  assert.deepEqual(await admin.launch({ ...view.settings.defaults, startsAt: launch.startsAt, settings: { throws: 4 } }), { ok: false, error: duelDiscipline.settingsError });
  const ok = await admin.launch({ ...view.settings.defaults, startsAt: launch.startsAt, size: 6, settings: { throws: 5 } });
  assert.ok(ok.ok);
  assert.deepEqual(ok.edition.settingsSummary, ['5 lancers par manche']);
});

test('réglages du salon du tournoi : catégories en snowflake ou vides, suppression parmi les durées proposées', () => {
  const current = defaultSettings(rocketLeague);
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
  const harness = arenaHarness();
  await service(harness).launch(launch);
  assert.equal((await service(harness).view()).current?.channel, null);
  const edition = (await harness.editions.active())!;
  await harness.channels.create({ editionId: edition.id, mode: 'dedicated', layout: 'channel', channelId: '123456789012345678', categoryId: null, discussionId: null, replays: [], tracker: null, posted: [], fallbackReason: null, archiveAttempts: 0, lostAt: null, archivedAt: null, deletedAt: null, purge: null, createdAt: new Date() });
  assert.deepEqual((await service(harness).view()).current?.channel, { status: 'dedicated', channelId: '123456789012345678', reason: null });
});
