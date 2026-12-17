import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PlayerSnapshot, PodiumRewards } from '../rl-ranks.types';
import { WeeklyDelta, allocateRewards, baselineUsable, podiumPayouts, rankCategories, sanitizeRewards, weeklyDelta } from './podium.rules';

const REWARDS: PodiumRewards = { wins: [15, 10, 5], mmr: [30, 20, 10], mvp: [30, 20, 10] };
const NOW_S = 1_800_000_000;

const snapshot = (wins: number | null, mvps: number | null, mmr: Partial<Record<'duel' | 'doubles' | 'standard', number>>): PlayerSnapshot => ({
  takenAt: NOW_S,
  wins,
  mvps,
  ranks: Object.entries(mmr).map(([playlist, value]) => ({ playlist: playlist as 'duel', tier: 10, division: 0, mmr: value as number, matches: 0, winStreak: 0 })),
});

const delta = (id: string, wins: number | null, mvps: number | null, gain: number | null): WeeklyDelta => ({
  discordId: id, epicName: `Epic${id}`, wins, mvps, mmrGain: gain === null ? null : { playlist: 'doubles', gain },
});

test('la semaine se mesure par différence de relevés, un compteur qui recule est ignoré', () => {
  const before = snapshot(100, 30, { duel: 600, doubles: 700 });
  const after = snapshot(112, 36, { duel: 580, doubles: 745, standard: 500 });
  assert.deepEqual(weeklyDelta({ discordId: 'a', epicName: 'A' }, before, after), {
    discordId: 'a', epicName: 'A', wins: 12, mvps: 6, mmrGain: { playlist: 'doubles', gain: 45 },
  });
  const reset = weeklyDelta({ discordId: 'a', epicName: 'A' }, before, snapshot(5, null, { duel: 590 }));
  assert.equal(reset.wins, null);
  assert.equal(reset.mvps, null);
  assert.equal(reset.mmrGain, null);
});

test('un relevé de plus de 8 jours ne sert pas de base', () => {
  assert.equal(baselineUsable(null, NOW_S), false);
  assert.equal(baselineUsable({ ...snapshot(1, 1, {}), takenAt: NOW_S - 7 * 86400 }, NOW_S), true);
  assert.equal(baselineUsable({ ...snapshot(1, 1, {}), takenAt: NOW_S - 9 * 86400 }, NOW_S), false);
});

test('les catégories classent victoires, montée de MMR et taux de MVP avec un minimum de victoires', () => {
  const [wins, mmr, mvp] = rankCategories([
    delta('a', 40, 10, 10),
    delta('b', 12, 9, 80),
    delta('c', 4, 4, null),
    delta('d', 0, 0, null),
    delta('e', 20, 4, 25),
    delta('f', 8, 2, 5),
  ], 5);
  assert.deepEqual(wins.entries.map((e) => [e.discordId, e.value]), [['a', 40], ['e', 20], ['b', 12]]);
  assert.deepEqual(mmr.entries.map((e) => [e.discordId, e.value, e.detail]), [['b', 80, 'Doubles'], ['e', 25, 'Doubles'], ['a', 10, 'Doubles']]);
  assert.deepEqual(mvp.entries.map((e) => [e.discordId, e.value]), [['b', 75], ['a', 25], ['f', 25]]);
});

test('un membre ne touche qu une récompense par semaine : la plus haute, sa place suivante reste vide', () => {
  const categories = allocateRewards(rankCategories([
    delta('a', 40, 30, 90),
    delta('b', 30, 3, 50),
    delta('c', 20, 2, null),
  ], 5), REWARDS);
  const byCategory = Object.fromEntries(categories.map((c) => [c.category, c.entries.map((e) => [e.discordId, e.reward, e.alreadyRewarded])]));
  assert.deepEqual(byCategory.mmr, [['a', 30, false], ['b', 20, false]]);
  assert.deepEqual(byCategory.mvp, [['a', 0, true], ['b', 0, true], ['c', 10, false]]);
  assert.deepEqual(byCategory.wins, [['a', 0, true], ['b', 0, true], ['c', 0, true]]);
  const payouts = podiumPayouts(categories);
  assert.equal(new Set(payouts.map((p) => p.discordId)).size, payouts.length);
  assert.equal(payouts.reduce((sum, p) => sum + p.amount, 0), 60);
});

test('un membre déjà récompensé cette semaine ne l est pas une seconde fois', () => {
  const categories = allocateRewards(rankCategories([delta('a', 10, 5, 30)], 5), REWARDS, ['a']);
  assert.deepEqual(podiumPayouts(categories), []);
  assert.ok(categories.every((c) => c.entries.every((e) => e.reward === 0)));
});

test('le total versé par semaine ne dépasse jamais 150 RC, même avec une grille à 50 partout', () => {
  const generous: PodiumRewards = { wins: [50, 50, 50], mmr: [50, 50, 50], mvp: [50, 50, 50] };
  const deltas = Array.from({ length: 9 }, (_, i) => delta(String(i), 50 - i, i < 3 ? 0 : 10 - i, i >= 3 && i < 6 ? 90 - i : null));
  const payouts = podiumPayouts(allocateRewards(rankCategories(deltas, 1), generous));
  assert.equal(payouts.reduce((sum, p) => sum + p.amount, 0), 150);
  assert.equal(payouts.length, 3);
  const partial = podiumPayouts(allocateRewards(rankCategories(deltas, 1), generous, [], 120));
  assert.deepEqual(partial.map((p) => p.amount).sort((a, b) => b - a), [50, 50, 20]);
});

test('les montants sont des entiers bornés de 0 à 50', () => {
  assert.deepEqual(
    sanitizeRewards({ wins: [12.6, -3, 'x'], mmr: [500, 20], mvp: 'nope' }, REWARDS),
    { wins: [13, 0, 5], mmr: [50, 20, 10], mvp: [30, 20, 10] },
  );
  assert.deepEqual(sanitizeRewards(undefined, REWARDS), REWARDS);
});
