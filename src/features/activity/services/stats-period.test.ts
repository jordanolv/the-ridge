import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bucketTotals, firstDate, parseStatsPeriod, periodStart, statsTimeline, sumSince } from './stats-period';

const NOW = new Date('2026-12-20T15:00:00Z');
const at = (iso: string) => new Date(iso);

test('période : 7d, 30d, all acceptées, 30 jours par défaut, le reste refusé', () => {
  assert.equal(parseStatsPeriod('7d'), '7d');
  assert.equal(parseStatsPeriod('30d'), '30d');
  assert.equal(parseStatsPeriod('all'), 'all');
  assert.equal(parseStatsPeriod(undefined), '30d');
  assert.equal(parseStatsPeriod(''), '30d');
  assert.equal(parseStatsPeriod('90d'), null);
  assert.equal(parseStatsPeriod(['7d']), null);
});

test('début de période : minuit à Paris du premier jour couvert, rien pour « Tout »', () => {
  assert.deepEqual(periodStart('7d', NOW), at('2026-12-13T23:00:00Z'));
  assert.deepEqual(periodStart('30d', NOW), at('2026-11-20T23:00:00Z'));
  assert.equal(periodStart('all', NOW), null);
  assert.deepEqual(periodStart('7d', at('2026-07-10T08:00:00Z')), at('2026-07-03T22:00:00Z'));
});

test('7 et 30 jours : une colonne par jour, aujourd’hui en dernier', () => {
  const week = statsTimeline('7d', null, NOW);
  assert.equal(week.granularity, 'day');
  assert.deepEqual(week.buckets, ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']);

  const month = statsTimeline('30d', at('2020-01-01T12:00:00Z'), NOW);
  assert.equal(month.buckets.length, 30);
  assert.equal(month.buckets[0], '2026-11-21');
});

test('« Tout » s’adapte à l’ancienneté : jours, semaines puis mois', () => {
  assert.deepEqual(statsTimeline('all', null, NOW), statsTimeline('30d', null, NOW));
  assert.equal(statsTimeline('all', at('2026-12-01T10:00:00Z'), NOW).granularity, 'day');

  const weeks = statsTimeline('all', at('2026-10-01T10:00:00Z'), NOW);
  assert.equal(weeks.granularity, 'week');
  assert.equal(weeks.buckets[0], '2026-09-28');
  assert.equal(weeks.buckets.at(-1), '2026-12-14');

  const months = statsTimeline('all', at('2025-03-15T10:00:00Z'), NOW);
  assert.equal(months.granularity, 'month');
  assert.equal(months.buckets[0], '2025-03-01');
  assert.equal(months.buckets.at(-1), '2026-12-01');
  assert.equal(months.buckets.length, 22);
});

test('les totaux par colonne suivent le jour de Paris et ignorent ce qui sort de la frise', () => {
  const entries = [
    { date: at('2026-12-19T23:30:00Z'), amount: 4 },
    { date: at('2026-12-20T00:00:00Z'), amount: 1 },
    { date: at('2026-12-13T22:59:00Z'), amount: 100 },
    { date: at('2026-12-14T09:00:00Z'), amount: 2 },
  ];
  assert.deepEqual(bucketTotals(entries, statsTimeline('7d', null, NOW)), [2, 0, 0, 0, 0, 0, 5]);

  const weeks = statsTimeline('all', at('2026-10-01T10:00:00Z'), NOW);
  const perWeek = bucketTotals(entries, weeks);
  assert.equal(perWeek.at(-1), 7);
  assert.equal(perWeek.at(-2), 100);
});

test('somme depuis une date et première activité datée', () => {
  const entries = [
    { date: at('2026-12-13T23:00:00Z'), amount: 3 },
    { date: at('2026-12-13T22:00:00Z'), amount: 50 },
  ];
  assert.equal(sumSince(entries, periodStart('7d', NOW)!), 3);
  assert.deepEqual(firstDate(entries, [{ date: at('2026-01-01T00:00:00Z'), amount: 1 }]), at('2026-01-01T00:00:00Z'));
  assert.equal(firstDate([], []), null);
});
