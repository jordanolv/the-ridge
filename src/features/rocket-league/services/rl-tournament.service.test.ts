import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ButtonStyle } from 'discord.js';
import { StoredTournament, TournamentSlot } from '../rocket-league.types';
import { slotKey } from './schedule.rules';
import { announcementText, tournamentComponents } from './rl-views';
import { RlHarness, anotherInstance, rlHarness } from '../testing/rl-fakes';

const NOW = 1_797_400_000;
const MIN = 60;

function slot(title: string, startTime: number, teamSize = 2, secondChance = true): TournamentSlot {
  const mode = title.replace(/^\dv\d /, '');
  return { key: slotKey(startTime, mode, teamSize), startTime, title, mode, teamSize, secondChanceTime: secondChance ? startTime + 15 * MIN : null };
}

function stored(overrides: Partial<StoredTournament> = {}): StoredTournament {
  return {
    id: '1', ...slot('2v2 Soccar', NOW), estimated: false, participants: [], secondChanceParticipants: [],
    announcementChannelId: null, announcementMessageId: null, announcementRoleId: null, announcedAt: null,
    ...overrides,
  };
}

const buttonsOf = (tournament: StoredTournament) =>
  tournamentComponents(tournament)[1].toJSON().components as { custom_id: string; label: string; style: number }[];
const textOf = announcementText;

const restarted = (h: RlHarness) => anotherInstance(h).tournaments;

test('une seule annonce, à T-30 du principal, avec le rôle, la seconde chance et les boutons', async () => {
  const h = rlHarness({ nowS: NOW, settings: { roleId: 'rl-role' } });
  await h.tournaments.upsertObserved([slot('2v2 Soccar', NOW + 3 * 60 * MIN)]);
  const [{ id, startTime, secondChanceTime }] = h.tournaments.docs;

  for (const nowS of [NOW, startTime - 31 * MIN]) {
    h.clock.nowS = nowS;
    assert.deepEqual(await h.services.tournaments.tick(), { announced: 0 });
  }
  assert.equal(h.discord.posts.length, 0);

  h.clock.nowS = startTime - 30 * MIN;
  assert.deepEqual(await h.services.tournaments.tick(), { announced: 1 });
  const [post] = h.discord.posts;
  assert.equal(post.channelId, 'tournaments-channel');
  assert.equal(post.tournament.announcementRoleId, 'rl-role');
  assert.equal(h.tournaments.docs[0].announcementMessageId, 'msg-1');
  assert.equal(textOf(post.tournament), `<@&rl-role> · 2v2 Soccar\n✅ Tournoi <t:${startTime}:t> · 0 inscrit : —\n🔁 Seconde chance <t:${secondChanceTime}:t> · 0 inscrit : —`);
  assert.deepEqual(buttonsOf(post.tournament).map((button) => button.label), ['Je participe', 'Seconde chance', 'Me désinscrire']);

  await h.services.tournaments.register(id, 'alice', 'join');
  await h.services.tournaments.register(id, 'bob', 'second');
  for (const nowS of [startTime - 29 * MIN, startTime - 15 * MIN, secondChanceTime! - 30 * MIN, startTime + MIN, secondChanceTime! - MIN]) {
    h.clock.nowS = nowS;
    assert.deepEqual(await h.services.tournaments.tick(), { announced: 0 });
  }
  assert.equal(h.discord.posts.length, 1);
});

test('les inscriptions modifient l annonce sur place sans perdre le rôle', async () => {
  const h = rlHarness({ nowS: NOW, settings: { roleId: 'rl-role' } });
  await h.tournaments.upsertObserved([slot('2v2 Soccar', NOW + 30 * MIN)]);
  await h.services.tournaments.tick();
  const [{ id }] = h.tournaments.docs;

  h.config.settings.roleId = 'autre-role';
  const result = await h.services.tournaments.register(id, 'alice', 'join');
  assert.ok('tournament' in result);
  assert.match(textOf(result.tournament), /^<@&rl-role> · 2v2 Soccar\n✅ Tournoi <t:\d+:t> · 1 inscrit : <@alice>\n🔁 Seconde chance <t:\d+:t> · 0 inscrit : —$/);
});

test('sans rôle configuré, l annonce ne mentionne aucun rôle', async () => {
  const h = rlHarness({ nowS: NOW });
  await h.tournaments.upsertObserved([slot('2v2 Soccar', NOW + 30 * MIN)]);
  await h.services.tournaments.tick();
  assert.equal(h.discord.posts[0].tournament.announcementRoleId, null);
  assert.doesNotMatch(textOf(h.discord.posts[0].tournament), /<@&/);
});

test('un tournoi découvert après T-30 est annoncé tant qu il n a pas commencé', async () => {
  const h = rlHarness({ nowS: NOW });
  await h.tournaments.upsertObserved([slot('3v3 Heatseeker', NOW + 10 * MIN, 3), slot('2v2 Soccar', NOW)]);
  assert.deepEqual(await h.services.tournaments.tick(), { announced: 1 });
  assert.deepEqual(h.discord.posts.map((post) => post.tournament.title), ['3v3 Heatseeker']);
});

test('pas de doublon après un redémarrage ni entre deux instances', async () => {
  const h = rlHarness({ nowS: NOW });
  await h.tournaments.upsertObserved([slot('2v2 Soccar', NOW + 20 * MIN)]);
  const [first, second] = await Promise.all([h.services.tournaments.tick(), restarted(h).tick()]);
  assert.equal(first.announced + second.announced, 1);
  h.clock.nowS += MIN;
  assert.deepEqual(await restarted(h).tick(), { announced: 0 });
  assert.equal(h.discord.posts.length, 1);
});

test('un redémarrage entre la réservation et l enregistrement du message ne reposte pas', async () => {
  const h = rlHarness({ nowS: NOW });
  await h.tournaments.upsertObserved([slot('2v2 Soccar', NOW + 20 * MIN)]);
  const [{ id }] = h.tournaments.docs;
  assert.ok(await h.tournaments.claimAnnouncement(id, NOW, null));
  assert.deepEqual(await restarted(h).tick(), { announced: 0 });
  assert.equal(h.discord.posts.length, 0);
});

test('transition : une annonce déjà publiée par l ancien système ne repart pas et n est pas suivie d un rappel', async () => {
  const h = rlHarness({ nowS: NOW, settings: { roleId: 'rl-role' } });
  await h.tournaments.upsertObserved([slot('2v2 Soccar', NOW + 2 * 60 * MIN)]);
  const [doc] = h.tournaments.docs;
  Object.assign(doc, { announcedAt: NOW - 60 * MIN, announcementChannelId: 'tournaments-channel', announcementMessageId: 'msg-ancien', participants: ['alice'] });

  for (const nowS of [doc.startTime - 30 * MIN, doc.startTime - 10 * MIN, doc.secondChanceTime! - 30 * MIN]) {
    h.clock.nowS = nowS;
    assert.deepEqual(await h.services.tournaments.tick(), { announced: 0 });
  }
  assert.equal(h.discord.posts.length, 0);
});

test('passage de l heure de début puis de la seconde chance : plus aucun message', async () => {
  const h = rlHarness({ nowS: NOW, settings: { roleId: 'rl-role' } });
  await h.tournaments.upsertObserved([slot('2v2 Soccar', NOW + 30 * MIN)]);
  const [{ id, startTime, secondChanceTime }] = h.tournaments.docs;
  await h.services.tournaments.tick();
  await h.services.tournaments.register(id, 'alice', 'join');

  for (let nowS = startTime - 29 * MIN; nowS <= secondChanceTime! + 60 * MIN; nowS += MIN) {
    h.clock.nowS = nowS;
    assert.deepEqual(await h.services.tournaments.tick(), { announced: 0 });
  }
  assert.equal(h.discord.posts.length, 1);
  assert.deepEqual(h.discord.shops, []);
  assert.deepEqual(h.discord.deletions, []);
  const fakeSettings = ['failNextPost', 'deletionFailures', 'missingMessages', 'forbiddenMessages'];
  assert.deepEqual(Object.keys(h.discord).filter((key) => !fakeSettings.includes(key)).sort(), ['deletions', 'posts', 'shops']);
});

test('les filtres du dashboard écartent les autres modes et tailles', async () => {
  const h = rlHarness({ nowS: NOW, settings: { modes: ['Snow Day'], teamSizes: [3] } });
  await h.tournaments.upsertObserved([
    slot('3v3 Snow Day', NOW + 30 * MIN, 3),
    slot('2v2 Snow Day', NOW + 29 * MIN, 2),
    slot('3v3 Soccar', NOW + 28 * MIN, 3),
  ]);
  await h.services.tournaments.tick();
  assert.deepEqual(h.discord.posts.map((post) => post.tournament.title), ['3v3 Snow Day']);
});

test('aucun message sans salon configuré ou fonction coupée', async () => {
  for (const settings of [{ channelId: null }, { enabled: false }]) {
    const h = rlHarness({ nowS: NOW, settings });
    await h.tournaments.upsertObserved([slot('2v2 Soccar', NOW + 20 * MIN)]);
    assert.deepEqual(await h.services.tournaments.tick(), { announced: 0 });
  }
});

test('une annonce ratée côté Discord est retentée au passage suivant', async () => {
  const h = rlHarness({ nowS: NOW });
  await h.tournaments.upsertObserved([slot('2v2 Soccar', NOW + 30 * MIN)]);
  h.discord.failNextPost = true;
  assert.deepEqual(await h.services.tournaments.tick(), { announced: 0 });
  assert.equal(h.logs[0].level, 'error');
  assert.equal(h.tournaments.docs[0].announcedAt, null);
  h.clock.nowS += MIN;
  assert.deepEqual(await h.services.tournaments.tick(), { announced: 1 });
});

test('un créneau estimé le dit dans l annonce', () => {
  assert.match(textOf(stored({ estimated: true })), /· ⚠️ horaire estimé\n/);
});

test('on ne peut plus s inscrire une fois le tournoi commencé', async () => {
  const h = rlHarness({ nowS: NOW });
  await h.tournaments.upsertObserved([slot('2v2 Soccar', NOW + MIN)]);
  const [stored] = h.tournaments.docs;
  h.clock.nowS = stored.startTime;
  assert.deepEqual(await h.services.tournaments.register(stored.id, 'alice', 'join'), { ok: false, reason: 'closed' });
  assert.deepEqual(await h.services.tournaments.register('inconnu', 'alice', 'join'), { ok: false, reason: 'unknown' });
});

test('seconde chance : inscription séparée, cumul possible, désinscription de tout', async () => {
  const h = rlHarness({ nowS: NOW });
  await h.tournaments.upsertObserved([slot('2v2 Soccar', NOW + 2 * 60 * MIN)]);
  const [{ id }] = h.tournaments.docs;

  await h.services.tournaments.register(id, 'alice', 'join');
  await h.services.tournaments.register(id, 'bob', 'second');
  await h.services.tournaments.register(id, 'carol', 'join');
  const both = await h.services.tournaments.register(id, 'carol', 'second');
  assert.ok('tournament' in both);
  assert.deepEqual([both.tournament.participants, both.tournament.secondChanceParticipants], [['alice', 'carol'], ['bob', 'carol']]);

  const left = await h.services.tournaments.register(id, 'carol', 'leave');
  assert.ok('tournament' in left);
  assert.deepEqual([left.tournament.participants, left.tournament.secondChanceParticipants], [['alice'], ['bob']]);
});

test('la seconde chance reste ouverte après le début du principal, puis ferme à son tour', async () => {
  const h = rlHarness({ nowS: NOW });
  await h.tournaments.upsertObserved([slot('2v2 Soccar', NOW + MIN)]);
  const [{ id, startTime, secondChanceTime }] = h.tournaments.docs;

  h.clock.nowS = startTime + MIN;
  assert.deepEqual(await h.services.tournaments.register(id, 'alice', 'join'), { ok: false, reason: 'closed' });
  assert.ok((await h.services.tournaments.register(id, 'alice', 'second')).ok);
  assert.ok((await h.services.tournaments.register(id, 'alice', 'leave')).ok);

  h.clock.nowS = secondChanceTime!;
  assert.deepEqual(await h.services.tournaments.register(id, 'alice', 'second'), { ok: false, reason: 'second-chance-closed' });
  assert.deepEqual(await h.services.tournaments.register(id, 'alice', 'leave'), { ok: false, reason: 'closed' });
});

test('sans seconde chance, ni bouton ni inscription', async () => {
  const h = rlHarness({ nowS: NOW });
  await h.tournaments.upsertObserved([slot('1v1 Hoops', NOW + 60 * MIN, 1, false)]);
  const [tournament] = h.tournaments.docs;
  assert.deepEqual(await h.services.tournaments.register(tournament.id, 'alice', 'second'), { ok: false, reason: 'no-second-chance' });
  assert.deepEqual(buttonsOf(tournament).map((button) => button.label), ['Je participe', 'Me désinscrire']);
  assert.doesNotMatch(textOf(tournament), /Seconde chance/);
  assert.equal(textOf(tournament), `🏆 1v1 Hoops\n✅ Tournoi <t:${tournament.startTime}:t> · 0 inscrit : —`);
});

test('l annonce affiche chaque session avec son heure, son compteur et ses inscrits, et les trois boutons sur une rangée', () => {
  const tournament = stored({ participants: ['alice', 'carol'], secondChanceParticipants: ['bob'] });
  assert.deepEqual(buttonsOf(tournament).map((button) => [button.label, button.custom_id, button.style]), [
    ['Je participe', 'rl:tournament:join:1', ButtonStyle.Success],
    ['Seconde chance', 'rl:tournament:second:1', ButtonStyle.Primary],
    ['Me désinscrire', 'rl:tournament:leave:1', ButtonStyle.Secondary],
  ]);
  assert.equal(textOf(tournament), `🏆 2v2 Soccar\n✅ Tournoi <t:${tournament.startTime}:t> · 2 inscrits : <@alice>, <@carol>\n🔁 Seconde chance <t:${tournament.secondChanceTime}:t> · 1 inscrit : <@bob>`);
});
