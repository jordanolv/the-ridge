import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TournamentSlot } from '../rocket-league.types';
import { slotKey } from './schedule.rules';
import { reminderContent } from './rl-views';
import { rlHarness } from '../testing/rl-fakes';

const NOW = 1_797_400_000;
const MIN = 60;

function slot(title: string, startTime: number, teamSize = 2): TournamentSlot {
  const mode = title.replace(/^\dv\d /, '');
  return { key: slotKey(startTime, mode, teamSize), startTime, title, mode, teamSize, secondChanceTime: startTime + 15 * MIN };
}

test('annonce 3 h avant avec boutons, puis rappel 30 min avant qui mentionne rôle et inscrits', async () => {
  const h = rlHarness({ nowS: NOW, settings: { roleId: 'rl-role' } });
  await h.tournaments.upsertObserved([slot('2v2 Soccar', NOW + 3 * 60 * MIN)]);
  const [stored] = h.tournaments.docs;

  assert.deepEqual(await h.services.reminders.tick(), { announced: 1, reminded: 0 });
  assert.equal(h.discord.posts[0].channelId, 'tournaments-channel');
  assert.deepEqual(await h.services.reminders.tick(), { announced: 0, reminded: 0 });

  await h.services.reminders.register(stored.id, 'alice', true);
  await h.services.reminders.register(stored.id, 'alice', true);
  await h.services.reminders.register(stored.id, 'bob', true);
  await h.services.reminders.register(stored.id, 'bob', false);

  h.clock.nowS = stored.startTime - 30 * MIN;
  assert.deepEqual(await h.services.reminders.tick(), { announced: 0, reminded: 1 });
  assert.deepEqual(await h.services.reminders.tick(), { announced: 0, reminded: 0 });

  const [reminder] = h.discord.reminders;
  assert.deepEqual(reminder.tournament.participants, ['alice']);
  assert.equal(reminder.tournament.announcementMessageId, 'msg-1');
  const content = reminderContent(reminder.tournament, reminder.roleId);
  assert.match(content, /<@&rl-role> <@alice>/);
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
  assert.deepEqual(await h.services.reminders.register(stored.id, 'alice', true), { ok: false, reason: 'closed' });
  assert.deepEqual(await h.services.reminders.register('inconnu', 'alice', true), { ok: false, reason: 'unknown' });
});

test('un créneau estimé le dit dans le rappel', () => {
  const content = reminderContent({
    id: '1', ...slot('2v2 Soccar', NOW), estimated: true, participants: [], announcementChannelId: null,
    announcementMessageId: null, announcedAt: null, remindedAt: null,
  }, null);
  assert.match(content, /horaire estimé/);
  assert.doesNotMatch(content, /<@/);
});
