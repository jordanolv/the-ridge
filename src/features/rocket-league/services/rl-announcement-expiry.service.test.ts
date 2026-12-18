import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TournamentSlot } from '../rocket-league.types';
import { ANNOUNCEMENT_DELETION_CLAIM_S, ANNOUNCEMENT_DELETIONS_PER_TICK } from '../rocket-league.constants';
import { startedAnnouncementsQuery, toDate } from '../repositories/rl-tournament.repository';
import { slotKey } from './schedule.rules';
import { RlHarness, anotherInstance, rlHarness } from '../testing/rl-fakes';

const NOW = 1_797_400_000;
const MIN = 60;
const START = NOW + 30 * MIN;

function slot(startTime: number, mode = 'Soccar'): TournamentSlot {
  return { key: slotKey(startTime, mode, 2), startTime, title: `2v2 ${mode}`, mode, teamSize: 2, secondChanceTime: startTime + 15 * MIN };
}

async function announced(h: RlHarness, ...startTimes: number[]) {
  await h.tournaments.upsertObserved(startTimes.map((startTime) => slot(startTime)));
  for (const startTime of [...startTimes].sort((a, b) => a - b)) {
    h.clock.nowS = startTime - 30 * MIN;
    await h.services.tournaments.tick();
  }
  assert.equal(h.discord.posts.length, startTimes.length);
}

const expire = (h: RlHarness, nowS: number) => {
  h.clock.nowS = nowS;
  return h.services.announcementExpiry.tick();
};

test('l annonce reste en place jusqu à la seconde du début, puis disparaît à ce contrôle', async () => {
  const h = rlHarness({ nowS: NOW });
  await announced(h, START);

  for (const nowS of [START - 30 * MIN, START - MIN, START - 1]) {
    assert.deepEqual(await expire(h, nowS), { removed: 0 });
  }
  assert.deepEqual(h.discord.deletions, []);

  assert.deepEqual(await expire(h, START), { removed: 1 });
  assert.deepEqual(h.discord.deletions, [{ channelId: 'tournaments-channel', messageId: 'msg-1' }]);
  assert.equal(h.tournaments.announcementDeletedAt.get(h.tournaments.docs[0].id), START);
});

test('un contrôle manqué au début retire l annonce au premier contrôle suivant, même après un redémarrage', async () => {
  const h = rlHarness({ nowS: NOW });
  await announced(h, START);

  h.clock.nowS = START + 3 * 60 * MIN;
  assert.deepEqual(await anotherInstance(h).announcementExpiry.tick(), { removed: 1 });
  assert.equal(h.discord.deletions.length, 1);
});

test('une annonce retirée ne l est qu une fois, contrôles répétés et instances concurrentes compris', async () => {
  const h = rlHarness({ nowS: NOW });
  await announced(h, START);

  h.clock.nowS = START;
  const results = await Promise.all([h.services.announcementExpiry.tick(), anotherInstance(h).announcementExpiry.tick()]);
  assert.equal(results.reduce((sum, result) => sum + result.removed, 0), 1);
  for (const nowS of [START + MIN, START + 15 * MIN, START + 24 * 60 * MIN]) {
    assert.deepEqual(await expire(h, nowS), { removed: 0 });
    assert.deepEqual(await anotherInstance(h).announcementExpiry.tick(), { removed: 0 });
  }
  assert.equal(h.discord.deletions.length, 1);
  assert.deepEqual(h.logs, []);
});

test('une instance arrêtée entre la réservation et la suppression ne bloque le retrait que le temps de sa réservation', async () => {
  const h = rlHarness({ nowS: NOW });
  await announced(h, START);
  const [{ id }] = h.tournaments.docs;
  assert.equal(await h.tournaments.claimAnnouncementDeletion(id, START, START - ANNOUNCEMENT_DELETION_CLAIM_S), true);

  assert.deepEqual(await expire(h, START + ANNOUNCEMENT_DELETION_CLAIM_S - 1), { removed: 0 });
  assert.deepEqual(h.discord.deletions, []);
  h.clock.nowS = START + ANNOUNCEMENT_DELETION_CLAIM_S;
  assert.deepEqual(await anotherInstance(h).announcementExpiry.tick(), { removed: 1 });
  assert.deepEqual(h.discord.deletions, [{ channelId: 'tournaments-channel', messageId: 'msg-1' }]);
  assert.equal(h.tournaments.announcementDeletedAt.get(id), START + ANNOUNCEMENT_DELETION_CLAIM_S);
});

test('une instance arrêtée après la suppression mais avant de la noter retrouve le message disparu', async () => {
  const h = rlHarness({ nowS: NOW });
  await announced(h, START);
  const [{ id }] = h.tournaments.docs;
  await h.tournaments.claimAnnouncementDeletion(id, START, START - ANNOUNCEMENT_DELETION_CLAIM_S);
  h.discord.missingMessages.add('msg-1');

  assert.deepEqual(await expire(h, START + ANNOUNCEMENT_DELETION_CLAIM_S), { removed: 1 });
  assert.ok(h.tournaments.announcementDeletedAt.has(id));
  assert.deepEqual(await expire(h, START + 2 * ANNOUNCEMENT_DELETION_CLAIM_S), { removed: 0 });
  assert.deepEqual(h.logs, []);
});

test('un message déjà supprimé à la main est considéré comme retiré, sans erreur ni nouvel essai', async () => {
  const h = rlHarness({ nowS: NOW });
  await announced(h, START);
  h.discord.missingMessages.add('msg-1');

  assert.deepEqual(await expire(h, START), { removed: 1 });
  assert.deepEqual(await expire(h, START + MIN), { removed: 0 });
  assert.deepEqual(h.discord.deletions, []);
  assert.deepEqual(h.logs, []);
});

test('sans le droit de supprimer, l annonce est signalée une fois au journal et laissée en place', async () => {
  const h = rlHarness({ nowS: NOW });
  await announced(h, START);
  h.discord.forbiddenMessages.add('msg-1');

  assert.deepEqual(await expire(h, START), { removed: 0 });
  assert.deepEqual(await expire(h, START + MIN), { removed: 0 });
  assert.deepEqual(await expire(h, START + 24 * 60 * MIN), { removed: 0 });
  assert.equal(h.logs.length, 1);
  assert.equal(h.logs[0].level, 'warning');
  assert.match(h.logs[0].message, /2v2 Soccar .*msg-1.*<#tournaments-channel>/);
});

test('une panne passagère de Discord reporte le retrait à la minute suivante', async () => {
  const h = rlHarness({ nowS: NOW });
  await announced(h, START);
  h.discord.deletionFailures = 1;

  assert.deepEqual(await expire(h, START), { removed: 0 });
  assert.equal(h.logs.length, 1);
  assert.match(h.logs[0].message, /Discord indisponible/);
  assert.deepEqual(await expire(h, START + MIN), { removed: 1 });
  assert.deepEqual(h.discord.deletions, [{ channelId: 'tournaments-channel', messageId: 'msg-1' }]);
});

test('seule l annonce du tournoi commencé part : ni les suivantes, ni les tests, ni les tournois jamais publiés', async () => {
  const h = rlHarness({ nowS: NOW });
  await announced(h, START, START + 60 * MIN);
  await h.tournaments.upsertObserved([slot(START - 2 * 60 * MIN, 'Hoops'), slot(START - 60 * MIN, 'Rumble')]);
  const [lostId] = h.tournaments.docs.filter((doc) => doc.mode === 'Rumble').map((doc) => doc.id);
  await h.tournaments.claimAnnouncement(lostId, START - 90 * MIN, null);

  h.clock.nowS = START - 10 * MIN;
  assert.equal((await h.services.tests.announce()).outcome, 'posted');
  assert.equal(h.testTournaments.docs[0].startTime, START);
  assert.equal(h.discord.posts.length, 3);

  assert.deepEqual(await expire(h, START), { removed: 1 });
  assert.deepEqual(h.discord.deletions.map((deletion) => deletion.messageId), ['msg-1']);

  assert.deepEqual(await expire(h, START + 59 * MIN), { removed: 0 });
  assert.deepEqual(await expire(h, START + 60 * MIN), { removed: 1 });
  assert.deepEqual(h.discord.deletions.map((deletion) => deletion.messageId), ['msg-1', 'msg-2']);
});

test('les annonces publiées dans un ancien salon sont retirées de ce salon', async () => {
  const h = rlHarness({ nowS: NOW });
  await announced(h, START);
  h.config.settings.channelId = 'nouveau-salon';

  await expire(h, START);
  assert.deepEqual(h.discord.deletions, [{ channelId: 'tournaments-channel', messageId: 'msg-1' }]);
});

test('couper les annonces au dashboard n empêche pas de retirer celles déjà publiées', async () => {
  const h = rlHarness({ nowS: NOW });
  await announced(h, START);
  h.config.settings.enabled = false;

  assert.deepEqual(await expire(h, START), { removed: 1 });
});

test('sans jeton Prime, la feature est éteinte et ne retire rien', async () => {
  const h = rlHarness({ nowS: NOW, token: null });
  await h.tournaments.upsertObserved([slot(START)]);
  const [{ id }] = h.tournaments.docs;
  await h.tournaments.claimAnnouncement(id, NOW, null);
  await h.tournaments.saveAnnouncement(id, 'tournaments-channel', 'msg-1');

  assert.deepEqual(await expire(h, START), { removed: 0 });
  assert.deepEqual(h.discord.deletions, []);
});

test('un arriéré se résorbe par lots, les tournois les plus récents d abord', async () => {
  const h = rlHarness({ nowS: NOW });
  const starts = Array.from({ length: ANNOUNCEMENT_DELETIONS_PER_TICK + 2 }, (_, index) => START + index * 60 * MIN);
  await announced(h, ...starts);
  const messageOf = new Map(h.discord.posts.map((post) => [post.tournament.startTime, post.messageId]));

  const resumeAt = starts[starts.length - 1] + MIN;
  assert.deepEqual(await expire(h, resumeAt), { removed: ANNOUNCEMENT_DELETIONS_PER_TICK });
  assert.deepEqual(h.discord.deletions.map((deletion) => deletion.messageId), [...starts].reverse().slice(0, ANNOUNCEMENT_DELETIONS_PER_TICK).map((start) => messageOf.get(start)));
  assert.deepEqual(await expire(h, resumeAt + MIN), { removed: 2 });
  assert.deepEqual(await expire(h, resumeAt + 2 * MIN), { removed: 0 });
});

test('la requête Mongo ne vise que les annonces publiées, pas encore retirées ni réservées, dont le tournoi a commencé', () => {
  const staleClaimS = START - ANNOUNCEMENT_DELETION_CLAIM_S;
  assert.deepEqual(startedAnnouncementsQuery(START, staleClaimS), {
    startsAt: { $lte: toDate(START) },
    announcementChannelId: { $ne: null },
    announcementMessageId: { $ne: null },
    announcementDeletedAt: null,
    $or: [{ announcementDeletionClaimedAt: null }, { announcementDeletionClaimedAt: { $lte: toDate(staleClaimS) } }],
  });
});
