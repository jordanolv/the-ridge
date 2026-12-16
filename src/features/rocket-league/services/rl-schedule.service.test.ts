import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PrimeScheduledTournament } from '../rocket-league.types';
import { PrimeError } from './prime.client';
import { rlHarness } from '../testing/rl-fakes';

const NOW = 1_797_400_000;
const HOUR = 3600;
const WEEK = 7 * 24 * HOUR;

function grid(...entries: [title: string, startTime: number, teamSize: number][]): PrimeScheduledTournament[] {
  return entries.map(([title, startTime, teamSize], index) => ({
    Time: startTime,
    ScheduleID: index,
    Tournaments: [
      { ID: index * 2, Title: title, StartTime: startTime, GameMode: 0, TeamSize: teamSize, ScheduleID: index },
      { ID: index * 2 + 1, Title: `${title} (2nd Chance)`, StartTime: startTime + 900, GameMode: 0, TeamSize: teamSize, ScheduleID: index },
    ],
  }));
}

test('la grille Prime est stockée sans doublon d une synchro à l autre', async () => {
  const h = rlHarness({ nowS: NOW });
  h.prime.schedule = grid(['2v2 Soccar', NOW + HOUR, 2], ['3v3 Snow Day', NOW + 2 * HOUR, 3]);

  assert.equal(await h.services.schedule.syncIfDue(), 'synced');
  h.clock.nowS += 6 * HOUR;
  h.prime.schedule = grid(['3v3 Snow Day', NOW + 2 * HOUR, 3], ['2v2 Heatseeker', NOW + 8 * HOUR, 2]);
  assert.equal(await h.services.schedule.syncIfDue(), 'synced');

  assert.deepEqual(h.tournaments.docs.map((doc) => doc.title), ['2v2 Soccar', '3v3 Snow Day', '2v2 Heatseeker']);
  assert.ok(h.tournaments.docs.every((doc) => !doc.estimated && doc.secondChanceTime === doc.startTime + 900));
});

test('pas plus d une requête GetSchedule toutes les 6 h, même en cas d échec', async () => {
  const h = rlHarness({ nowS: NOW });
  h.prime.schedule = new PrimeError('Tournaments/Search/GetSchedule', 503, 'HttpError');

  assert.equal(await h.services.schedule.syncIfDue(), 'fallback');
  h.clock.nowS += 6 * HOUR - 1;
  assert.equal(await h.services.schedule.syncIfDue(), 'not-due');
  h.clock.nowS += 1;
  assert.equal(await h.services.schedule.syncIfDue(), 'fallback');
  assert.deepEqual(h.prime.calls, ['GetSchedule:EU', 'GetSchedule:EU']);
});

test('Prime en panne : les créneaux observés 7 jours plus tôt reviennent, marqués estimés', async () => {
  const h = rlHarness({ nowS: NOW - WEEK });
  h.prime.schedule = grid(['2v2 Soccar', NOW - WEEK + HOUR, 2], ['3v3 Pentathlon', NOW - WEEK + 5 * HOUR, 3]);
  await h.services.schedule.syncIfDue();

  h.clock.nowS = NOW;
  h.prime.schedule = new PrimeError('Tournaments/Search/GetSchedule', 403, 'AccessExpired');
  assert.equal(await h.services.schedule.syncIfDue(), 'fallback');

  const estimated = h.tournaments.docs.filter((doc) => doc.estimated);
  assert.deepEqual(estimated.map((doc) => [doc.title, doc.startTime, doc.secondChanceTime]), [
    ['2v2 Soccar', NOW + HOUR, NOW + HOUR + 900],
    ['3v3 Pentathlon', NOW + 5 * HOUR, NOW + 5 * HOUR + 900],
  ]);
  assert.equal(h.config.statuses.at(-1)?.outcome, 'fallback');
  assert.match(h.logs.at(-1)!.message, /AccessExpired/);
});

test('une grille vide est traitée comme une panne', async () => {
  const h = rlHarness({ nowS: NOW });
  h.prime.schedule = [];
  assert.equal(await h.services.schedule.syncIfDue(), 'fallback');
});

test('le repli est rejoué sans doublon et la vraie grille remplace les estimations', async () => {
  const h = rlHarness({ nowS: NOW - WEEK });
  h.prime.schedule = grid(['2v2 Soccar', NOW - WEEK + HOUR, 2], ['2v2 Hoops', NOW - WEEK + 3 * HOUR, 2]);
  await h.services.schedule.syncIfDue();

  h.clock.nowS = NOW;
  h.prime.schedule = new Error('fetch failed');
  await h.services.schedule.syncIfDue();
  h.clock.nowS += 6 * HOUR;
  await h.services.schedule.syncIfDue();
  h.clock.nowS = NOW;
  h.config.lastFetchAt = null;
  await h.services.schedule.syncIfDue();
  assert.equal(h.tournaments.docs.filter((doc) => doc.estimated).length, 2);

  h.config.lastFetchAt = null;
  h.prime.schedule = grid(['2v2 Soccar', NOW + HOUR, 2], ['3v3 Soccar', NOW + 3 * HOUR, 3]);
  assert.equal(await h.services.schedule.syncIfDue(), 'synced');
  const upcoming = h.tournaments.docs.filter((doc) => doc.startTime > NOW);
  assert.deepEqual(upcoming.map((doc) => [doc.title, doc.estimated]), [['2v2 Soccar', false], ['3v3 Soccar', false]]);
});

test('au retour de Prime, une estimation non confirmée avant le premier vrai tournoi est effacée', async () => {
  const h = rlHarness({ nowS: NOW - WEEK });
  h.prime.schedule = grid(['2v2 Hoops', NOW - WEEK + HOUR, 2]);
  await h.services.schedule.syncIfDue();

  h.clock.nowS = NOW;
  h.prime.schedule = new Error('fetch failed');
  await h.services.schedule.syncIfDue();
  assert.equal(h.tournaments.docs.filter((doc) => doc.estimated).length, 1);

  h.config.lastFetchAt = null;
  h.prime.schedule = grid(['3v3 Soccar', NOW + 3 * HOUR, 3]);
  await h.services.schedule.syncIfDue();
  assert.deepEqual(h.tournaments.docs.filter((doc) => doc.startTime > NOW).map((doc) => doc.title), ['3v3 Soccar']);
});

test('l erreur journalisée ne contient jamais le jeton', async () => {
  const h = rlHarness({ nowS: NOW, token: 'secret-prime-token' });
  h.prime.schedule = new Error('upstream rejected Bearer secret-prime-token');
  await h.services.schedule.syncIfDue();
  assert.ok(h.logs.length > 0);
  assert.ok(h.logs.every((entry) => !entry.message.includes('secret-prime-token')));
  assert.ok(h.config.statuses.every((status) => !status.error?.includes('secret-prime-token')));
});

test('fonction coupée au dashboard : aucune requête', async () => {
  const h = rlHarness({ nowS: NOW, settings: { enabled: false } });
  assert.equal(await h.services.schedule.syncIfDue(), 'disabled');
  assert.deepEqual(h.prime.calls, []);
});

test('sans PRIME_API_TOKEN, tout est désactivé proprement', async () => {
  const h = rlHarness({ nowS: NOW, token: null });
  h.tournaments.docs.push({
    id: 'x', key: 'k', startTime: NOW + 60, title: '2v2 Soccar', mode: 'Soccar', teamSize: 2, secondChanceTime: null,
    estimated: false, participants: ['u1'], secondChanceParticipants: [], announcementChannelId: null, announcementMessageId: null,
    announcedAt: null, remindedAt: null, secondChanceRemindedAt: null,
  });

  assert.equal(h.services.enabled, false);
  assert.equal(await h.services.schedule.syncIfDue(), 'no-token');
  assert.deepEqual(await h.services.reminders.tick(), { announced: 0, reminded: 0 });
  assert.equal(await h.services.shop.publishNow(), 'no-token');
  assert.deepEqual(h.prime.calls, []);
  assert.equal(h.discord.posts.length + h.discord.reminders.length + h.discord.shops.length, 0);
});
