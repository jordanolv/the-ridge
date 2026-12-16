import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PrimeScheduledTournament } from '../rocket-league.types';
import { PrimeError } from './prime.client';
import { anotherInstance, rlHarness } from '../testing/rl-fakes';
import { slotsFromSchedule } from './schedule.rules';

const NOW = Date.UTC(2026, 11, 16, 8, 30) / 1000;
const MIN = 60;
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

test('une seule tentative par créneau, même en cas d échec, et rien entre deux créneaux', async () => {
  const h = rlHarness({ nowS: NOW });
  h.prime.schedule = new PrimeError('Tournaments/Search/GetSchedule', 503, 'HttpError');

  assert.equal(await h.services.schedule.syncIfDue(), 'fallback');
  for (const offset of [10 * MIN, 29 * MIN, 30 * MIN, 3 * HOUR, 6 * HOUR - 1]) {
    h.clock.nowS = NOW + offset;
    assert.equal(await h.services.schedule.syncIfDue(), 'not-due');
  }
  h.clock.nowS = NOW + 6 * HOUR;
  assert.equal(await h.services.schedule.syncIfDue(), 'fallback');
  assert.deepEqual(h.prime.calls, ['GetSchedule:EU', 'GetSchedule:EU']);
});

async function callsOverDay(dayStartS: number, hours: number, fail: boolean): Promise<number[]> {
  const h = rlHarness({ nowS: dayStartS });
  h.prime.schedule = fail ? new Error('fetch failed') : grid(['2v2 Soccar', dayStartS + 30 * HOUR, 2]);
  const calledAt: number[] = [];
  for (let t = dayStartS + 30; t < dayStartS + hours * HOUR; t += 10 * MIN) {
    h.clock.nowS = t;
    const before = h.prime.calls.length;
    await h.services.schedule.syncIfDue();
    if (h.prime.calls.length > before) calledAt.push(t - 30);
  }
  return calledAt;
}

test('cadence du cron sur une journée : 9 h 30, 15 h 30, 21 h 30 à Paris, jamais la nuit', async () => {
  const day = Date.UTC(2026, 11, 15, 23) / 1000;
  for (const fail of [false, true]) {
    assert.deepEqual(await callsOverDay(day, 24, fail), [day + 9.5 * HOUR, day + 15.5 * HOUR, day + 21.5 * HOUR]);
  }
});

test('changement d heure : trois requêtes aux heures de Paris', async () => {
  const spring = Date.UTC(2026, 2, 28, 23) / 1000;
  assert.deepEqual((await callsOverDay(spring, 23, false)).map((t) => new Date(t * 1000).toISOString()),
    ['2026-03-29T07:30:00.000Z', '2026-03-29T13:30:00.000Z', '2026-03-29T19:30:00.000Z']);
  const autumn = Date.UTC(2026, 9, 24, 22) / 1000;
  assert.deepEqual((await callsOverDay(autumn, 25, true)).map((t) => new Date(t * 1000).toISOString()),
    ['2026-10-25T08:30:00.000Z', '2026-10-25T14:30:00.000Z', '2026-10-25T20:30:00.000Z']);
});

test('un redémarrage ou une seconde instance ne relancent pas la requête du créneau', async () => {
  const h = rlHarness({ nowS: NOW });
  h.prime.schedule = new Error('fetch failed');
  const outcomes = await Promise.all([h.services.schedule.syncIfDue(), anotherInstance(h).schedule.syncIfDue()]);
  assert.deepEqual([...outcomes].sort(), ['fallback', 'not-due']);
  h.clock.nowS = NOW + 15 * MIN;
  assert.equal(await anotherInstance(h).schedule.syncIfDue(), 'not-due');
  assert.deepEqual(h.prime.calls, ['GetSchedule:EU']);
});

test('créneau manqué : pas de rattrapage la nuit, le suivant part à son heure', async () => {
  const h = rlHarness({ nowS: NOW + 12 * HOUR });
  h.prime.schedule = grid(['2v2 Soccar', NOW + 30 * HOUR, 2]);
  for (let t = NOW + 12 * HOUR + 30 * MIN; t < NOW + 24 * HOUR; t += 10 * MIN) {
    h.clock.nowS = t;
    assert.equal(await h.services.schedule.syncIfDue(), 'not-due');
  }
  h.clock.nowS = NOW + 24 * HOUR;
  assert.equal(await h.services.schedule.syncIfDue(), 'synced');
  assert.equal(h.prime.calls.length, 1);
});

test('synchro et annonce à T-30 au même instant : une seule annonce par tournoi', async () => {
  const evening = NOW + 12 * HOUR;
  const h = rlHarness({ nowS: evening });
  await h.tournaments.upsertObserved(slotsFromSchedule(grid(['2v2 Soccar', evening + 30 * MIN, 2])));
  h.prime.schedule = grid(['2v2 Soccar', evening + 30 * MIN, 2], ['3v3 Hoops', evening + 30 * MIN, 3]);

  await Promise.all([h.services.schedule.syncIfDue(), h.services.tournaments.tick(), anotherInstance(h).tournaments.tick()]);
  for (const offset of [MIN, 2 * MIN, 29 * MIN]) {
    h.clock.nowS = evening + offset;
    await Promise.all([h.services.tournaments.tick(), anotherInstance(h).tournaments.tick(), h.services.schedule.syncIfDue()]);
  }
  assert.deepEqual(h.discord.posts.map((post) => post.tournament.title).sort(), ['2v2 Soccar', '3v3 Hoops']);
  assert.deepEqual(h.prime.calls, ['GetSchedule:EU']);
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
  h.config.lastScheduleSlot = null;
  await h.services.schedule.syncIfDue();
  assert.equal(h.tournaments.docs.filter((doc) => doc.estimated).length, 2);

  h.config.lastScheduleSlot = null;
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

  h.config.lastScheduleSlot = null;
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
    announcementRoleId: null, announcedAt: null,
  });

  assert.equal(h.services.enabled, false);
  assert.equal(await h.services.schedule.syncIfDue(), 'no-token');
  assert.deepEqual(await h.services.tournaments.tick(), { announced: 0 });
  assert.equal(await h.services.shop.publishNow(), 'no-token');
  assert.deepEqual(h.prime.calls, []);
  assert.equal(h.discord.posts.length + h.discord.shops.length, 0);
});
