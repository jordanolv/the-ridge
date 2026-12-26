import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARCHETYPES, DEFAULT_CAR } from '../modules/rocket-league/rocket-league.rules';
import { rocketLeague } from '../modules/rocket-league/rocket-league.module';
import { kickoffLaunch } from '../testing/arena-fakes';
import { arenaChannelHarness } from '../testing/arena-channel-fakes';
import { ArenaAdminService } from './arena-admin.service';

type Harness = ReturnType<typeof arenaChannelHarness>;

const START = new Date('2026-12-24T10:00:00Z');
const NO_REWARDS = { champion: 0, finalist: 0, semifinalist: 0 };
const launchInput = (rewards = NO_REWARDS) => kickoffLaunch({ startsAt: '2026-12-26T19:00:00.000Z', bracketSize: 8, rewards });

function harnessWith(configure: (harness: Harness) => void = () => {}, layout: 'channel' | 'category' = 'category') {
  const harness = arenaChannelHarness(START, undefined, layout);
  harness.settings.settings.announceChannelId = 'announce';
  configure(harness);
  return harness;
}

const adminOf = (harness: Harness) =>
  new ArenaAdminService({
    discipline: rocketLeague,
    editions: harness.editions,
    channels: harness.channels,
    channelCleanup: harness.channelService,
    settings: harness.settings,
    lifecycle: harness.lifecycle,
    now: () => harness.now(),
  });

async function register(harness: Harness, ids: string[]) {
  for (const id of ids) {
    await harness.player.saveProfile({ id, displayName: `Membre ${id}` }, { stats: ARCHETYPES[0].stats, car: DEFAULT_CAR });
    await harness.player.register({ id, displayName: `Membre ${id}` }, 'join');
  }
}

async function runToEnd(harness: Harness) {
  for (let i = 0; i < 14 && (await harness.editions.latest())?.status !== 'finished'; i++) await harness.lifecycle.forceNext();
}

async function cancelledEdition(harness: Harness) {
  const edition = await harness.lifecycle.launch(launchInput());
  await harness.lifecycle.cancel();
  return edition;
}

const recordOf = async (harness: Harness, editionId: string) => (await harness.channels.byEdition(editionId))!;
const alive = (harness: Harness, id: string | null) => Boolean(id) && harness.gateway.existing.has(id!);

test('suppression d’une édition terminée : infos, discussion puis catégorie effacées, récompenses et données gardées, rien de recréé', async () => {
  const harness = harnessWith();
  const edition = await harness.lifecycle.launch(launchInput({ champion: 30, finalist: 15, semifinalist: 5 }));
  await register(harness, ['1', '2', '3']);
  await runToEnd(harness);
  const awards = harness.prizes.awards.length;
  assert.ok(awards > 0);
  const { channelId, discussionId, categoryId } = await recordOf(harness, edition.id);

  const result = await adminOf(harness).deleteEdition(edition.id);
  assert.deepEqual(result, { ok: true, alreadyDeleted: false, channels: { status: 'done', reason: null, keptCategory: false } });
  assert.deepEqual(harness.gateway.deleted, [channelId, discussionId, categoryId]);
  assert.ok(harness.gateway.existing.has('announce'));
  assert.ok((await recordOf(harness, edition.id)).deletedAt);

  assert.equal(await harness.editions.byId(edition.id), null);
  assert.equal(await harness.editions.latest(), null);
  assert.deepEqual(await harness.editions.finished(10), []);
  const view = await adminOf(harness).view();
  assert.deepEqual(view.history, []);
  assert.deepEqual(view.pendingCleanup, []);
  const summary = await harness.player.summary({ id: '1', displayName: 'Membre 1' });
  assert.equal(summary.edition, null);
  assert.deepEqual(summary.hallOfFame, []);
  assert.equal((await harness.player.matchDetail('1', edition.matches.find(match => match.winner)?.id ?? 'x', edition.id)).ok, false);

  assert.equal(harness.prizes.awards.length, awards, 'aucun versement repris ni rejoué');
  assert.equal((await harness.editions.rewardedLaunchesAfter(new Date(0))).length, 1, 'le lancement récompensé compte toujours pour la semaine');

  const messages = harness.gateway.messages.length;
  const channels = harness.gateway.channels.size;
  harness.setNow(new Date(START.getTime() + 40 * 24 * 3600_000));
  await harness.channelService.sync();
  await harness.lifecycle.forceNext();
  assert.equal(harness.gateway.messages.length, messages);
  assert.equal(harness.gateway.channels.size, channels);
});

test('seule une édition terminée ou annulée se supprime, la fin normale et l’annulation ne suppriment rien', async () => {
  const harness = harnessWith();
  const edition = await harness.lifecycle.launch(launchInput());
  assert.deepEqual(await adminOf(harness).deleteEdition(edition.id), { ok: false, error: 'Seule une édition terminée ou annulée de cette discipline peut être supprimée.' });
  assert.deepEqual(await adminOf(harness).deleteEdition('inconnue'), { ok: false, error: 'Seule une édition terminée ou annulée de cette discipline peut être supprimée.' });
  await harness.lifecycle.cancel();
  await harness.channelService.sync();
  assert.deepEqual(harness.gateway.deleted, []);
  assert.ok((await harness.editions.byId(edition.id))?.status === 'cancelled');
  assert.deepEqual(
    (await adminOf(harness).view()).history.map(entry => [entry.number, entry.status]),
    [[1, 'cancelled']],
    'une édition annulée apparaît dans l’historique de l’admin pour pouvoir être supprimée',
  );
});

test('numéro jamais réutilisé et récurrence calée sur le lancement supprimé', async () => {
  const harness = harnessWith(h => (h.settings.settings.recurrence = { enabled: true, registrationDays: 2 }));
  const first = await cancelledEdition(harness);
  const due = await harness.lifecycle.nextRecurrenceAt();
  assert.ok((await adminOf(harness).deleteEdition(first.id)).ok);
  assert.deepEqual(await harness.lifecycle.nextRecurrenceAt(), due);
  const second = await harness.lifecycle.launch(launchInput());
  assert.equal(second.number, 2);
});

test('les autres éditions, une catégorie qui contient un salon ajouté à la main et les salons partagés sont préservés', async () => {
  const harness = harnessWith();
  const first = await cancelledEdition(harness);
  const firstRecord = await recordOf(harness, first.id);
  const second = await harness.lifecycle.launch(launchInput());
  const secondRecord = await recordOf(harness, second.id);
  harness.gateway.foreignInCategory.set(firstRecord.categoryId!, 1);

  const result = await adminOf(harness).deleteEdition(first.id);
  assert.deepEqual(result, { ok: true, alreadyDeleted: false, channels: { status: 'done', reason: null, keptCategory: true } });
  assert.deepEqual(harness.gateway.deleted, [firstRecord.channelId, firstRecord.discussionId]);
  assert.ok(harness.warnings.some(warning => warning.includes(`<#${firstRecord.categoryId}>`)));
  for (const id of [secondRecord.channelId, secondRecord.discussionId, secondRecord.categoryId]) assert.ok(alive(harness, id));
});

test('un salon partagé enregistré par erreur sur l’édition n’est jamais supprimé', async () => {
  const harness = harnessWith();
  const edition = await cancelledEdition(harness);
  const record = await recordOf(harness, edition.id);
  harness.settings.settings.announceChannelId = record.discussionId;
  await adminOf(harness).deleteEdition(edition.id);
  assert.deepEqual(harness.gateway.deleted, [record.channelId]);
  assert.ok(alive(harness, record.discussionId));
  assert.ok(alive(harness, record.categoryId), 'la catégorie contient encore le salon partagé');
});

test('échec partiel : identifiants gardés, reprise par le cron ou depuis l’admin, sans double suppression', async () => {
  const harness = harnessWith();
  const edition = await cancelledEdition(harness);
  const { channelId, discussionId, categoryId } = await recordOf(harness, edition.id);
  harness.gateway.failOn('delete', 2, discussionId!);

  const first = await adminOf(harness).deleteEdition(edition.id);
  assert.deepEqual(first, { ok: true, alreadyDeleted: false, channels: { status: 'pending', reason: 'Discord indisponible (delete)', keptCategory: false } });
  const pending = await recordOf(harness, edition.id);
  assert.deepEqual([pending.channelId, pending.discussionId, pending.categoryId], [channelId, discussionId, categoryId]);
  assert.ok(pending.purge && !pending.deletedAt);
  assert.deepEqual((await adminOf(harness).view()).pendingCleanup, [{ id: edition.id, number: 1 }]);

  await harness.channelService.sync();
  assert.ok(!(await recordOf(harness, edition.id)).deletedAt, 'le cron réessaie et échoue encore');
  assert.equal(harness.warnings.filter(warning => warning.includes('non effacés')).length, 1, 'un seul avertissement pour la même erreur');

  const retried = await adminOf(harness).deleteEdition(edition.id);
  assert.deepEqual(retried, { ok: true, alreadyDeleted: true, channels: { status: 'done', reason: null, keptCategory: false } });
  assert.deepEqual(harness.gateway.deleted, [channelId, discussionId, categoryId]);
  assert.deepEqual((await adminOf(harness).view()).pendingCleanup, []);
});

test('demande de nettoyage impossible à enregistrer : l’édition n’est pas masquée, un nouveau clic aboutit', async () => {
  const harness = harnessWith();
  const edition = await cancelledEdition(harness);
  const update = harness.channels.update.bind(harness.channels);
  harness.channels.update = async () => {
    throw new Error('Mongo indisponible');
  };
  await assert.rejects(adminOf(harness).deleteEdition(edition.id), /Mongo indisponible/);
  harness.channels.update = update;
  assert.equal((await harness.editions.byId(edition.id))?.status, 'cancelled');
  assert.deepEqual(harness.gateway.deleted, []);
  const retried = await adminOf(harness).deleteEdition(edition.id);
  assert.deepEqual(retried, { ok: true, alreadyDeleted: false, channels: { status: 'done', reason: null, keptCategory: false } });
});

test('arrêt juste après avoir masqué l’édition : la demande est déjà en base, le cron efface les salons', async () => {
  const harness = harnessWith();
  const edition = await cancelledEdition(harness);
  const { channelId, discussionId, categoryId } = await recordOf(harness, edition.id);
  await harness.channelService.requestPurge(edition.id, await harness.settings.get());
  assert.equal(await harness.editions.markDeleted(edition.id, harness.now()), 'deleted');
  assert.deepEqual((await adminOf(harness).view()).pendingCleanup, [{ id: edition.id, number: 1 }]);
  await harness.channelService.sync();
  assert.deepEqual(harness.gateway.deleted, [channelId, discussionId, categoryId]);
  assert.deepEqual((await adminOf(harness).view()).pendingCleanup, []);
});

test('une purge en échec reste proposée à la reprise, quel que soit le nombre d’éditions supprimées depuis', async () => {
  const harness = harnessWith();
  const stuck = await cancelledEdition(harness);
  harness.gateway.failOn('delete', 1000, (await recordOf(harness, stuck.id)).discussionId!);
  await adminOf(harness).deleteEdition(stuck.id);
  for (let i = 0; i < 9; i++) {
    const edition = await cancelledEdition(harness);
    await adminOf(harness).deleteEdition(edition.id);
  }
  assert.deepEqual((await adminOf(harness).view()).pendingCleanup, [{ id: stuck.id, number: 1 }]);
});

test('échec puis reprise par le seul cron', async () => {
  const harness = harnessWith();
  const edition = await cancelledEdition(harness);
  const { categoryId } = await recordOf(harness, edition.id);
  harness.gateway.failOn('delete', 1, categoryId!);
  assert.equal((await adminOf(harness).deleteEdition(edition.id)).ok, true);
  assert.ok(alive(harness, categoryId));
  await harness.channelService.sync();
  assert.ok(!alive(harness, categoryId));
  assert.ok((await recordOf(harness, edition.id)).deletedAt);
});

test('salons déjà supprimés à la main : la suppression aboutit et efface le reste', async () => {
  const harness = harnessWith();
  const edition = await cancelledEdition(harness);
  const { channelId, discussionId, categoryId } = await recordOf(harness, edition.id);
  harness.gateway.removeByHand(channelId!);
  const result = await adminOf(harness).deleteEdition(edition.id);
  assert.equal(result.ok && result.channels.status, 'done');
  assert.deepEqual(harness.gateway.deleted, [discussionId, categoryId]);
});

test('ancien salon unique archivé : seul le salon de l’édition part, la catégorie d’archive commune reste', async () => {
  const harness = harnessWith(h => (h.settings.settings.channel = { ...h.settings.settings.channel, archiveCategoryId: 'cat-archives' }), 'channel');
  const edition = await harness.lifecycle.launch(launchInput());
  await register(harness, ['1', '2']);
  await runToEnd(harness);
  const record = await recordOf(harness, edition.id);
  assert.ok(record.archivedAt);
  assert.equal(harness.gateway.channels.get(record.channelId!)!.categoryId, 'cat-archives');

  await adminOf(harness).deleteEdition(edition.id);
  assert.deepEqual(harness.gateway.deleted, [record.channelId], 'la catégorie d’archive commune n’est pas supprimée');
});

test('édition en repli sur le salon des annonces : rien à effacer, le salon partagé reste', async () => {
  const harness = harnessWith(h => (h.gateway.denyCreation = true));
  const edition = await cancelledEdition(harness);
  const before = [...harness.gateway.deleted];
  const result = await adminOf(harness).deleteEdition(edition.id);
  assert.deepEqual(result, { ok: true, alreadyDeleted: false, channels: { status: 'none', reason: null, keptCategory: false } });
  assert.deepEqual(harness.gateway.deleted, before);
  assert.ok(harness.gateway.existing.has('announce'));
});

test('édition supprimée dont le salon a déjà été effacé par la fin normale : rien de plus', async () => {
  const harness = harnessWith(h => (h.settings.settings.channel = { ...h.settings.settings.channel, deleteAfterDays: 1 }));
  const edition = await cancelledEdition(harness);
  harness.setNow(new Date(START.getTime() + 3 * 24 * 3600_000));
  await harness.channelService.sync();
  await harness.channelService.sync();
  const deleted = [...harness.gateway.deleted];
  assert.ok(deleted.length > 0);
  const result = await adminOf(harness).deleteEdition(edition.id);
  assert.deepEqual(result, { ok: true, alreadyDeleted: false, channels: { status: 'done', reason: null, keptCategory: false } });
  assert.deepEqual(harness.gateway.deleted, deleted);
});
