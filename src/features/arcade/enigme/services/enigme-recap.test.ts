import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Solver } from '../models/enigme-state.model';
import { buildChronosFile, chronoLine, fitLines, formatDuration, hasChrono, overflowLine, paginateLines } from './enigme-recap';
import { podiumSolvers, rankSolvers } from './enigme-ranking';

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
  assert.deepEqual(fitLines(lines, 'un\ndeux\ntrois'.length), { shown: lines, hidden: [] });
});

const crowd = (size: number) => Array.from({ length: size }, (_, i) =>
  solver(`${10n ** 17n + BigInt(i)}`, ((i * 7_919) % size + 1) * 1_000, i % 4 === 0));

test('au-delà du budget, les dernières lignes sont résumées sans dépasser la limite', () => {
  const lines = rankSolvers(crowd(500)).map(chronoLine);
  const budget = 2_500;
  const fitted = fitLines(lines, budget);

  assert.ok(fitted.hidden.length > 0);
  assert.deepEqual([...fitted.shown, ...fitted.hidden], lines);
  for (const published of [true, false]) {
    assert.ok([...fitted.shown, overflowLine(fitted.hidden.length, published)].join('\n').length <= budget);
  }
});

test('les chronos en trop se découpent en messages sous la limite, sans perte ni doublon', () => {
  const lines = ['**⏱️ Suite des chronos**', ...rankSolvers(crowd(2_000)).map(chronoLine)];
  const pages = paginateLines(lines, 2_000);

  assert.ok(pages.length > 1);
  for (const page of pages) assert.ok(page.length <= 2_000, `${page.length} caractères`);
  assert.deepEqual(pages.join('\n').split('\n'), lines);
});

test('pas de chrono en trop, pas de message', () => {
  assert.deepEqual(paginateLines([], 2_000), []);
});

test('le fichier des chronos liste chaque joueur une fois, dans l\'ordre du classement', () => {
  const solvers = crowd(500);
  const ranked = rankSolvers(solvers);
  const podiumIds = podiumSolvers(solvers).map((s) => s.userId);
  const rows = buildChronosFile('Énigme', ranked, podiumIds, (id) => `joueur-${id}`)
    .split('\n')
    .filter((line) => /^\d+\. /.test(line));

  assert.equal(rows.length, solvers.length);
  const names = rows.map((row) => row.match(/joueur-(\d+)/)![1]);
  assert.deepEqual(names, ranked.map((s) => s.userId));
  assert.equal(new Set(names).size, solvers.length);
  podiumIds.forEach((id, i) => assert.ok(rows[names.indexOf(id)].includes(['🥇', '🥈', '🥉'][i])));
  assert.ok(rows.filter((row) => row.includes('(indice, hors podium)')).length === solvers.filter((s) => s.usedHint).length);
});

test('le fichier écarte une bonne réponse sans chrono enregistré', () => {
  const legacy = { userId: 'legacy', at: new Date() } as Solver;
  const text = buildChronosFile('Énigme', [solver('a', 4_000), legacy], ['a'], (id) => id);
  assert.equal(text, 'Énigme\n\n1. 🥇 a · 4 s\n');
});
