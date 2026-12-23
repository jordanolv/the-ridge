import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hubActivityFrom, type HubGameStates } from './games-hub-activity';

const MORNING = new Date('2026-12-23T08:00:00Z');
const QUIZ_POST = new Date('2026-12-23T12:00:00Z');
const states = (patch: Partial<HubGameStates>): HubGameStates => ({
  bingo: null,
  justePrix: null,
  avalanche: null,
  enigme: null,
  quiz: null,
  quizPostAt: QUIZ_POST,
  ...patch,
});

test('bingo : numéros différents déjà joués sur 100, doublons comptés une fois', () => {
  const { live } = hubActivityFrom(states({ bingo: { activeThreadId: 't', activeGuesses: [4, 8, 4, 15] } }), MORNING);
  assert.deepEqual(live, [{ game: 'bingo', played: 3, total: 100 }]);
});

test('avalanche : inscrits, puis survivants sur le nombre de joueurs une fois les éliminations lancées', () => {
  const players = { a: 1, b: 2, c: 3, d: 4 };
  assert.deepEqual(hubActivityFrom(states({ avalanche: { activeThreadId: 't', players } }), MORNING).live, [
    { game: 'avalanche', phase: 'registration', players: 4 },
  ]);
  const running = { activeThreadId: 't', players, eliminationTimes: [MORNING, MORNING, MORNING], eliminatedNumbers: [2, 4] };
  assert.deepEqual(hubActivityFrom(states({ avalanche: running }), MORNING).live, [
    { game: 'avalanche', phase: 'elimination', players: 4, survivors: 2 },
  ]);
});

test('juste prix, énigme et quiz : joueurs ou gagnants', () => {
  const { live } = hubActivityFrom(
    states({
      justePrix: { activeThreadId: 't', guesses: { a: { value: 1, at: MORNING }, b: { value: 2, at: MORNING } } },
      enigme: { activeThreadId: 't', solvers: [{ userId: 'a', at: MORNING, durationMs: 1, usedHint: false }] },
      quiz: { activeMessageId: 'm', activeQuestions: [{} as never], activeAnswers: { a: 0, b: 1, c: 2 } },
    }),
    MORNING,
  );
  assert.deepEqual(live, [
    { game: 'justePrix', players: 2 },
    { game: 'enigme', solvers: 1 },
    { game: 'quiz', players: 3 },
  ]);
});

test('à venir : seulement les départs plus tard dans la journée, et le quiz s’il est activé et pas encore posté', () => {
  const bingoAt = new Date('2026-12-23T11:00:00Z');
  const tomorrow = new Date('2026-12-24T11:00:00Z');
  const base = { bingo: { nextSpawnAt: bingoAt }, enigme: { nextSpawnAt: tomorrow }, justePrix: { nextSpawnAt: new Date('2026-12-23T07:00:00Z') } };
  assert.deepEqual(hubActivityFrom(states(base), MORNING).upcoming, [
    { game: 'bingo', at: bingoAt },
    { game: 'quiz', at: QUIZ_POST },
  ]);
  assert.deepEqual(hubActivityFrom(states({ ...base, quiz: { enabled: false } }), MORNING).upcoming, [{ game: 'bingo', at: bingoAt }]);
  assert.deepEqual(hubActivityFrom(states({}), new Date('2026-12-23T13:00:00Z')).upcoming, []);
});
