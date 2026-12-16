import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ButtonStyle, ContainerBuilder } from 'discord.js';
import { StoredTournament, TournamentSlot } from '../rocket-league.types';
import { slotKey } from './schedule.rules';
import { reminderMessages, tournamentComponents } from './rl-views';
import { rlHarness } from '../testing/rl-fakes';

const NOW = 1_797_400_000;
const MIN = 60;

function slot(title: string, startTime: number, teamSize = 2, secondChance = true): TournamentSlot {
  const mode = title.replace(/^\dv\d /, '');
  return { key: slotKey(startTime, mode, teamSize), startTime, title, mode, teamSize, secondChanceTime: secondChance ? startTime + 15 * MIN : null };
}

function stored(overrides: Partial<StoredTournament> = {}): StoredTournament {
  return {
    id: '1', ...slot('2v2 Soccar', NOW), estimated: false, participants: [], secondChanceParticipants: [],
    announcementChannelId: null, announcementMessageId: null, announcedAt: null, remindedAt: null, secondChanceRemindedAt: null,
    ...overrides,
  };
}

function containerOf(tournament: StoredTournament) {
  const [container] = tournamentComponents(tournament) as ContainerBuilder[];
  return container.toJSON() as { components: { type: number; content?: string; components?: { custom_id: string; label: string; style: number }[] }[] };
}

const buttonsOf = (tournament: StoredTournament) => containerOf(tournament).components.flatMap((component) => component.components ?? []);
const textOf = (tournament: StoredTournament) => containerOf(tournament).components.map((component) => component.content ?? '').join('\n');

test('annonce 3 h avant avec boutons, puis rappel 30 min avant qui mentionne rôle et inscrits', async () => {
  const h = rlHarness({ nowS: NOW, settings: { roleId: 'rl-role' } });
  await h.tournaments.upsertObserved([slot('2v2 Soccar', NOW + 3 * 60 * MIN)]);
  const [stored] = h.tournaments.docs;

  assert.deepEqual(await h.services.reminders.tick(), { announced: 1, reminded: 0 });
  assert.equal(h.discord.posts[0].channelId, 'tournaments-channel');
  assert.deepEqual(await h.services.reminders.tick(), { announced: 0, reminded: 0 });

  await h.services.reminders.register(stored.id, 'alice', 'join');
  await h.services.reminders.register(stored.id, 'alice', 'join');
  await h.services.reminders.register(stored.id, 'bob', 'join');
  await h.services.reminders.register(stored.id, 'bob', 'leave');

  h.clock.nowS = stored.startTime - 30 * MIN;
  assert.deepEqual(await h.services.reminders.tick(), { announced: 0, reminded: 1 });
  assert.deepEqual(await h.services.reminders.tick(), { announced: 0, reminded: 0 });

  const [reminder] = h.discord.reminders;
  assert.deepEqual(reminder.tournament.participants, ['alice']);
  assert.equal(reminder.tournament.announcementMessageId, 'msg-1');
  assert.deepEqual(reminder.reminder, { entry: 'main', roleId: 'rl-role', userIds: ['alice'] });
  const content = reminderMessages(reminder.tournament, reminder.reminder)[0].content;
  assert.match(content, /<@&rl-role> <@alice>/);
  assert.match(content, new RegExp(`Seconde chance à <t:${stored.secondChanceTime}:t>`));
  assert.match(content, new RegExp(`<t:${stored.startTime}:t>`));
});

test('un tournoi découvert tard est annoncé puis rappelé dans la foulée', async () => {
  const h = rlHarness({ nowS: NOW });
  await h.tournaments.upsertObserved([slot('3v3 Heatseeker', NOW + 10 * MIN, 3)]);
  assert.deepEqual(await h.services.reminders.tick(), { announced: 0, reminded: 1 });
  assert.equal(h.discord.posts.length, 1);
  assert.equal(h.discord.reminders[0].tournament.announcementMessageId, 'msg-1');
});

test('les filtres du dashboard écartent les autres modes et tailles', async () => {
  const h = rlHarness({ nowS: NOW, settings: { modes: ['Snow Day'], teamSizes: [3] } });
  await h.tournaments.upsertObserved([
    slot('3v3 Snow Day', NOW + 60 * MIN, 3),
    slot('2v2 Snow Day', NOW + 61 * MIN, 2),
    slot('3v3 Soccar', NOW + 62 * MIN, 3),
  ]);
  await h.services.reminders.tick();
  assert.deepEqual(h.discord.posts.map((post) => post.tournament.title), ['3v3 Snow Day']);
});

test('aucun message sans salon configuré ou fonction coupée', async () => {
  for (const settings of [{ channelId: null }, { enabled: false }]) {
    const h = rlHarness({ nowS: NOW, settings });
    await h.tournaments.upsertObserved([slot('2v2 Soccar', NOW + 20 * MIN)]);
    assert.deepEqual(await h.services.reminders.tick(), { announced: 0, reminded: 0 });
  }
});

test('une annonce ratée côté Discord est retentée au passage suivant', async () => {
  const h = rlHarness({ nowS: NOW });
  await h.tournaments.upsertObserved([slot('2v2 Soccar', NOW + 2 * 60 * MIN)]);
  h.discord.failNextPost = true;
  assert.deepEqual(await h.services.reminders.tick(), { announced: 0, reminded: 0 });
  assert.equal(h.logs[0].level, 'error');
  assert.deepEqual(await h.services.reminders.tick(), { announced: 1, reminded: 0 });
});

test('une annonce ratée au moment du rappel est retentée avant tout rappel', async () => {
  const h = rlHarness({ nowS: NOW });
  await h.tournaments.upsertObserved([slot('2v2 Soccar', NOW + 10 * MIN)]);
  h.discord.failNextPost = true;
  assert.deepEqual(await h.services.reminders.tick(), { announced: 0, reminded: 0 });
  assert.equal(h.discord.reminders.length, 0);
  h.clock.nowS += MIN;
  assert.deepEqual(await h.services.reminders.tick(), { announced: 0, reminded: 1 });
  assert.equal(h.discord.posts.length, 1);
  assert.equal(h.discord.reminders[0].tournament.announcementMessageId, 'msg-1');
});

test('on ne peut plus s inscrire une fois le tournoi commencé', async () => {
  const h = rlHarness({ nowS: NOW });
  await h.tournaments.upsertObserved([slot('2v2 Soccar', NOW + MIN)]);
  const [stored] = h.tournaments.docs;
  h.clock.nowS = stored.startTime;
  assert.deepEqual(await h.services.reminders.register(stored.id, 'alice', 'join'), { ok: false, reason: 'closed' });
  assert.deepEqual(await h.services.reminders.register('inconnu', 'alice', 'join'), { ok: false, reason: 'unknown' });
});

test('un créneau estimé le dit dans le rappel', () => {
  const content = reminderMessages(stored({ estimated: true }), { entry: 'main', roleId: null, userIds: [] })[0].content;
  assert.match(content, /horaire estimé/);
  assert.doesNotMatch(content, /<@/);
});

test('seconde chance : inscription séparée, cumul possible, désinscription de tout', async () => {
  const h = rlHarness({ nowS: NOW });
  await h.tournaments.upsertObserved([slot('2v2 Soccar', NOW + 2 * 60 * MIN)]);
  const [{ id }] = h.tournaments.docs;

  await h.services.reminders.register(id, 'alice', 'join');
  await h.services.reminders.register(id, 'bob', 'second');
  await h.services.reminders.register(id, 'carol', 'join');
  const both = await h.services.reminders.register(id, 'carol', 'second');
  assert.ok('tournament' in both);
  assert.deepEqual([both.tournament.participants, both.tournament.secondChanceParticipants], [['alice', 'carol'], ['bob', 'carol']]);

  const left = await h.services.reminders.register(id, 'carol', 'leave');
  assert.ok('tournament' in left);
  assert.deepEqual([left.tournament.participants, left.tournament.secondChanceParticipants], [['alice'], ['bob']]);
});

test('la seconde chance reste ouverte après le début du principal, puis ferme à son tour', async () => {
  const h = rlHarness({ nowS: NOW });
  await h.tournaments.upsertObserved([slot('2v2 Soccar', NOW + MIN)]);
  const [{ id, startTime, secondChanceTime }] = h.tournaments.docs;

  h.clock.nowS = startTime + MIN;
  assert.deepEqual(await h.services.reminders.register(id, 'alice', 'join'), { ok: false, reason: 'closed' });
  assert.ok((await h.services.reminders.register(id, 'alice', 'second')).ok);
  assert.ok((await h.services.reminders.register(id, 'alice', 'leave')).ok);

  h.clock.nowS = secondChanceTime!;
  assert.deepEqual(await h.services.reminders.register(id, 'alice', 'second'), { ok: false, reason: 'second-chance-closed' });
  assert.deepEqual(await h.services.reminders.register(id, 'alice', 'leave'), { ok: false, reason: 'closed' });
});

test('sans seconde chance, ni bouton ni inscription', async () => {
  const h = rlHarness({ nowS: NOW });
  await h.tournaments.upsertObserved([slot('1v1 Hoops', NOW + 60 * MIN, 1, false)]);
  const [tournament] = h.tournaments.docs;
  assert.deepEqual(await h.services.reminders.register(tournament.id, 'alice', 'second'), { ok: false, reason: 'no-second-chance' });
  assert.deepEqual(buttonsOf(tournament).map((button) => button.label), ['Je participe', 'Me désinscrire']);
  assert.doesNotMatch(textOf(tournament), /Seconde chance/);
  assert.match(textOf(tournament), /Inscrits : personne/);
});

test('l annonce affiche l heure de la seconde chance, les deux compteurs et les trois boutons', () => {
  const tournament = stored({ participants: ['alice', 'carol'], secondChanceParticipants: ['bob'] });
  assert.deepEqual(buttonsOf(tournament).map((button) => [button.label, button.custom_id, button.style]), [
    ['Je participe', 'rl:tournament:join:1', ButtonStyle.Success],
    ['Seconde chance', 'rl:tournament:second:1', ButtonStyle.Primary],
    ['Me désinscrire', 'rl:tournament:leave:1', ButtonStyle.Secondary],
  ]);
  const text = textOf(tournament);
  assert.match(text, new RegExp(`🔁 Seconde chance : <t:${tournament.secondChanceTime}:t>`));
  assert.match(text, /✋ Tournoi principal \(2\) : <@alice> <@carol>/);
  assert.match(text, /🔁 Seconde chance \(1\) : <@bob>/);
});

test('rappels : le principal à T-30, la seconde chance à 30 min de SON heure, sans relancer les inscrits aux deux', async () => {
  const h = rlHarness({ nowS: NOW, settings: { roleId: 'rl-role' } });
  await h.tournaments.upsertObserved([slot('2v2 Soccar', NOW + 2 * 60 * MIN)]);
  const [{ id, startTime, secondChanceTime }] = h.tournaments.docs;
  await h.services.reminders.tick();
  await h.services.reminders.register(id, 'alice', 'join');
  await h.services.reminders.register(id, 'bob', 'second');
  await h.services.reminders.register(id, 'carol', 'join');
  await h.services.reminders.register(id, 'carol', 'second');

  h.clock.nowS = startTime - 30 * MIN;
  assert.deepEqual(await h.services.reminders.tick(), { announced: 0, reminded: 1 });
  assert.deepEqual(h.discord.reminders.map((sent) => sent.reminder), [{ entry: 'main', roleId: 'rl-role', userIds: ['alice', 'carol'] }]);

  h.clock.nowS = secondChanceTime! - 30 * MIN;
  assert.deepEqual(await h.services.reminders.tick(), { announced: 0, reminded: 1 });
  h.clock.nowS = startTime + MIN;
  assert.deepEqual(await h.services.reminders.tick(), { announced: 0, reminded: 0 });

  const second = h.discord.reminders[1];
  assert.deepEqual(second.reminder, { entry: 'secondChance', roleId: null, userIds: ['bob'] });
  const content = reminderMessages(second.tournament, second.reminder)[0].content;
  assert.match(content, new RegExp(`la seconde chance commence <t:${secondChanceTime}:R>`));
  assert.match(content, /<@bob>$/);
  assert.doesNotMatch(content, /<@&rl-role>|<@alice>|<@carol>/);
});

test('personne d inscrit à la seule seconde chance : pas de second rappel', async () => {
  const h = rlHarness({ nowS: NOW });
  await h.tournaments.upsertObserved([slot('2v2 Soccar', NOW + 2 * 60 * MIN)]);
  const [{ id, secondChanceTime }] = h.tournaments.docs;
  await h.services.reminders.tick();
  await h.services.reminders.register(id, 'carol', 'join');
  await h.services.reminders.register(id, 'carol', 'second');

  h.clock.nowS = secondChanceTime! - 30 * MIN;
  await h.services.reminders.tick();
  assert.deepEqual(h.discord.reminders.map((sent) => sent.reminder.entry), ['main']);
});
