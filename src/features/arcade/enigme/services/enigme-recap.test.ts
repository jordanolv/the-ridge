import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Solver } from '../models/enigme-state.model';
import { chronoLine, fitLines, formatDuration, hasChrono } from './enigme-recap';

const solver = (userId: string, durationMs: number, usedHint = false): Solver =>
  ({ userId, at: new Date(), durationMs, usedHint });

test('le chrono se lit en secondes, minutes ou heures', () => {
  assert.equal(formatDuration(42_000), '42 s');
  assert.equal(formatDuration(125_000), '2 min 05 s');
  assert.equal(formatDuration(3_780_000), '1 h 03 min');
});

test('une ligne de chrono distingue les réponses avec indice', () => {
  assert.equal(chronoLine(solver('a', 65_000)), '🧠 <@a> · 1 min 05 s');
  assert.equal(chronoLine(solver('b', 9_000, true)), '💡 <@b> · 9 s');
});

test('une bonne réponse d\'avant le chrono personnel n\'a pas de chrono à afficher', () => {
  assert.equal(hasChrono(solver('a', 12_000)), true);
  assert.equal(hasChrono({ userId: 'legacy', at: new Date() } as Solver), false);
});

test('toutes les lignes sont gardées quand elles tiennent', () => {
  const lines = ['un', 'deux', 'trois'];
  assert.deepEqual(fitLines(lines, 'un\ndeux\ntrois'.length), lines);
});

test('au-delà du budget, les dernières lignes sont résumées sans dépasser la limite', () => {
  const lines = Array.from({ length: 500 }, (_, i) => chronoLine(solver(`${10n ** 17n + BigInt(i)}`, (i + 1) * 61_000, i % 4 === 0)));
  const budget = 2_500;
  const fitted = fitLines(lines, budget);

  assert.ok(fitted.join('\n').length <= budget);
  assert.deepEqual(fitted.slice(0, -1), lines.slice(0, fitted.length - 1));
  const hidden = lines.length - (fitted.length - 1);
  assert.equal(fitted.at(-1), `-# … et ${hidden} autres`);
});
