import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { HubQuizState, HubResult, RevealedQuiz } from '../games-hub.types';
import { textsOf } from '../testing/games-hub-fakes';
import { faqReply, quizAnswersReply, revealedQuiz, settledResults, winnersReply } from './games-hub-replies';
import { gamesHubReply, type GamesHubSources } from './games-hub-buttons.service';
import { samplePanelData } from '../testing/games-hub-fakes';

const NOW = new Date('2026-12-16T15:00:00Z');
const at = (iso: string) => new Date(iso);

const yesterdayQuiz: RevealedQuiz = {
  revealedAt: at('2026-12-15T21:00:00Z'),
  questions: [
    { id: 'q1', question: 'Plus haut sommet des Alpes ?', choices: ['Cervin', 'Mont Blanc'], answer: 1, explanation: 'Il culmine à 4 806 m.', theme: 'Montagne' },
    { id: 'q2', question: 'Capitale du Népal ?', choices: ['Katmandou', 'Pokhara'], answer: 0, explanation: null, theme: 'Géographie' },
  ],
  firstCorrect: { q1: '900000000000000001' },
};

const quiz = (overrides: Partial<HubQuizState> = {}): HubQuizState => ({
  enabled: true,
  running: false,
  postHour: 13,
  revealHour: 22,
  lastRevealed: null,
  ...overrides,
});

test('Réponses du quiz : rien n’est révélé tant qu’aucun quiz n’a été révélé, avec l’heure de révélation si un quiz tourne', () => {
  const text = textsOf(quizAnswersReply({ quiz: quiz({ running: true }), now: NOW }));
  assert.match(text, /Aucun quiz révélé pour l’instant/);
  assert.match(text, /réponses arrivent à 22h/);
});

test('Réponses du quiz : après la révélation, questions et bonnes réponses s’affichent', () => {
  const text = textsOf(quizAnswersReply({ quiz: quiz({ lastRevealed: yesterdayQuiz }), now: NOW }));
  assert.match(text, /Plus haut sommet des Alpes \?/);
  assert.match(text, /✅ \*\*Mont Blanc\*\*/);
  assert.match(text, /✅ \*\*Katmandou\*\*/);
  assert.match(text, /Il culmine à 4 806 m/);
});

test('Réponses du quiz : pendant le quiz du jour, seul le précédent quiz déjà révélé sort', () => {
  const text = textsOf(quizAnswersReply({ quiz: quiz({ running: true, lastRevealed: yesterdayQuiz }), now: NOW }));
  assert.match(text, /Mont Blanc/);
  assert.match(text, /Le quiz du jour est en cours/);
});

test('Réponses du quiz : une révélation datée du futur reste cachée', () => {
  const future = { ...yesterdayQuiz, revealedAt: at('2026-12-16T21:00:00Z') };
  assert.equal(revealedQuiz(quiz({ lastRevealed: future }), NOW), null);
  const text = textsOf(quizAnswersReply({ quiz: quiz({ lastRevealed: future, running: true }), now: NOW }));
  assert.doesNotMatch(text, /Mont Blanc|Plus haut sommet/);
});

const results: HubResult[] = [
  { game: 'justePrix', userId: '900000000000000002', rank: 1, at: at('2026-12-15T20:00:00Z') },
  { game: 'enigme', userId: '900000000000000003', rank: 2, at: at('2026-12-14T20:00:00Z') },
  { game: 'enigme', userId: '900000000000000004', rank: 1, at: at('2026-12-14T20:00:00Z') },
];

test('Gagnants : les résultats d’un jeu encore en cours sont écartés, ceux des parties précédentes restent', () => {
  const live: HubResult = { game: 'justePrix', userId: '900000000000000009', rank: 1, at: at('2026-12-16T12:30:00Z') };
  const kept = settledResults([live, ...results], [{ game: 'justePrix', startedAt: at('2026-12-16T11:00:00Z') }], NOW);
  assert.deepEqual(kept.map(r => r.userId), ['900000000000000002', '900000000000000003', '900000000000000004']);
  assert.equal(settledResults([{ ...live, at: at('2026-12-17T00:00:00Z') }], [], NOW).length, 0);
});

test('Gagnants : jeux du midi et premiers du dernier quiz révélé, jamais ceux du quiz en cours', () => {
  const text = textsOf(winnersReply({
    results,
    active: [{ game: 'bingo', startedAt: at('2026-12-16T11:00:00Z') }],
    quiz: quiz({ running: true, lastRevealed: yesterdayQuiz }),
    now: NOW,
  }));
  assert.match(text, /💰 Juste Prix · 🥇 <@900000000000000002>/);
  assert.match(text, /🧩 Énigme · 🥈 <@900000000000000003>/);
  assert.match(text, /Montagne · ⚡ <@900000000000000001>/);
  assert.match(text, /En cours : 🎯 Bingo, ❓ Quiz du jour/);
  assert.doesNotMatch(text, /Mont Blanc/);
});

test('Gagnants : message clair quand personne n’a encore gagné', () => {
  const text = textsOf(winnersReply({ results: [], active: [], quiz: quiz(), now: NOW }));
  assert.match(text, /Aucun gagnant récent/);
  assert.doesNotMatch(text, /Dernier quiz révélé/);
});

test('FAQ : un guide court par jeu, avec les horaires du quiz', () => {
  const text = textsOf(faqReply({ postHour: 13, revealHour: 22 }));
  for (const game of ['Énigme', 'Bingo', 'Juste Prix', 'Avalanche', 'Quiz du jour']) assert.match(text, new RegExp(game));
  assert.match(text, /Quiz du jour\*\* · 13h/);
  assert.match(text, /récap à 22h/);
});

test('chaque bouton charge seulement ce dont il a besoin', async () => {
  const calls: string[] = [];
  const sources: GamesHubSources = {
    panelData: async () => (calls.push('panel'), samplePanelData()),
    recentResults: async limit => (calls.push(`results:${limit}`), results),
    activeGames: async () => (calls.push('active'), []),
    quiz: async () => (calls.push('quiz'), quiz({ lastRevealed: yesterdayQuiz })),
  };
  assert.match(textsOf(await gamesHubReply('quiz', sources, NOW)), /Mont Blanc/);
  assert.deepEqual(calls, ['quiz']);
  calls.length = 0;
  assert.match(textsOf(await gamesHubReply('winners', sources, NOW)), /Gagnants récents/);
  assert.deepEqual(calls.sort(), ['active', 'quiz', 'results:20']);
  calls.length = 0;
  assert.match(textsOf(await gamesHubReply('faq', sources, NOW)), /FAQ/);
  assert.deepEqual(calls, ['quiz']);
});
