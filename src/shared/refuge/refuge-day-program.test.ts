import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayProgram, parisDayAt, type DayProgramFacts } from './refuge-day-program';

const facts = (overrides: Partial<DayProgramFacts> = {}): DayProgramFacts => ({
  day: '2026-12-28',
  middayGame: null,
  liveGames: [],
  quiz: { enabled: true, running: false, postHour: 13, revealHour: 22 },
  parties: [],
  ...overrides,
});

test('heure de Paris, été comme hiver', () => {
  assert.equal(parisDayAt('2026-12-28', 12).toISOString(), '2026-12-28T11:00:00.000Z');
  assert.equal(parisDayAt('2026-07-14', 13.5).toISOString(), '2026-07-14T11:30:00.000Z');
});

test('jeu du midi, quiz et soirée du jour, triés par heure', () => {
  const program = dayProgram(
    facts({
      middayGame: 'enigme',
      parties: [{ name: 'Among Us', game: 'Among Us', startsAt: new Date('2026-12-28T20:00:00Z'), started: false }],
    }),
  );
  assert.deepEqual(
    program.map(item => [item.emoji, item.title, item.detail, item.startsAt.toISOString(), item.live]),
    [
      ['🧩', 'Énigme', null, '2026-12-28T11:00:00.000Z', false],
      ['❓', 'Quiz du jour', 'réponses à 22h', '2026-12-28T12:00:00.000Z', false],
      ['🎉', 'Among Us', 'Among Us', '2026-12-28T20:00:00.000Z', false],
    ],
  );
});

test('Avalanche : rendez-vous aux éliminations, inscriptions rappelées, en cours dès les inscriptions', () => {
  const [avalanche] = dayProgram(facts({ middayGame: 'avalanche', liveGames: ['avalanche'], quiz: { enabled: false, running: false, postHour: 13, revealHour: 22 } }));
  assert.equal(avalanche.title, 'L\'Avalanche');
  assert.equal(avalanche.detail, 'inscriptions jusqu’à 13h');
  assert.equal(avalanche.startsAt.toISOString(), '2026-12-28T12:30:00.000Z');
  assert.equal(avalanche.live, true);
});

test('quiz coupé : absent ; quiz publié : en cours', () => {
  assert.deepEqual(dayProgram(facts({ quiz: { enabled: false, running: false, postHour: 13, revealHour: 22 } })), []);
  assert.equal(dayProgram(facts({ quiz: { enabled: true, running: true, postHour: 13, revealHour: 22 } }))[0].live, true);
});

test('soirées : celles d’un autre jour sont écartées, sauf une soirée encore en cours', () => {
  const program = dayProgram(
    facts({
      quiz: { enabled: false, running: false, postHour: 13, revealHour: 22 },
      parties: [
        { name: 'Demain', game: '', startsAt: new Date('2026-12-29T19:00:00Z'), started: false },
        { name: 'Hier soir', game: 'Valorant', startsAt: new Date('2026-12-27T22:00:00Z'), started: true },
      ],
    }),
  );
  assert.deepEqual(program.map(item => [item.title, item.detail, item.live]), [['Hier soir', 'Valorant', true]]);
});
