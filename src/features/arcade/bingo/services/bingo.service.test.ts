import { afterEach, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Message } from 'discord.js';
import type { BotClient } from '../../../../bot/client';
import { UserService } from '../../../user/services/user.service';
import type { IBingoStateDoc } from '../models/bingo-state.model';
import { BingoRepository } from '../repositories/bingo.repository';
import { BingoService } from './bingo.service';

const THREAD = 'fil-bingo';
const TARGET = 77;

interface FakeBingo {
  activeThreadId: string;
  activeTarget: number;
  activeLastGuesserId?: string;
  activeGuesses: number[];
  activeGuessers: string[];
  activeBonusNumbers: number[];
}

let bingo: FakeBingo;
let attempts: Map<string, number>;

const snapshot = () => structuredClone(bingo) as unknown as IBingoStateDoc;

function newGame(): void {
  bingo = { activeThreadId: THREAD, activeTarget: TARGET, activeGuesses: [], activeGuessers: [], activeBonusNumbers: [] };
}

function guess(userId: string, num: number): Promise<void> {
  const message = {
    author: { id: userId, bot: false },
    inGuild: () => true,
    content: String(num),
    channel: { id: THREAD, send: async () => undefined },
    react: async () => undefined,
    reply: async () => undefined,
  } as unknown as Message;
  return BingoService.handleMessage(message, {} as BotClient);
}

beforeEach(() => {
  newGame();
  attempts = new Map();
  mock.method(BingoRepository, 'get', async () => snapshot());
  mock.method(BingoRepository, 'registerGuess', async (userId: string, num: number) => {
    const firstOfGame = !bingo.activeGuessers.includes(userId);
    bingo.activeLastGuesserId = userId;
    bingo.activeGuesses.push(num);
    bingo.activeGuessers.push(userId);
    return { state: snapshot(), firstOfGame };
  });
  mock.method(UserService, 'recordArcadeAttempt', async (userId: string, game: string) => {
    assert.equal(game, 'bingo');
    attempts.set(userId, (attempts.get(userId) ?? 0) + 1);
  });
});

afterEach(() => mock.restoreAll());

test('cinq propositions du même joueur dans une partie ne comptent qu’une partie jouée', async () => {
  const turns: [string, number][] = [
    ['alice', 1], ['bob', 2], ['alice', 3], ['bob', 4], ['alice', 5],
    ['bob', 6], ['alice', 7], ['bob', 8], ['alice', 9],
  ];
  for (const [userId, num] of turns) await guess(userId, num);

  assert.equal(bingo.activeGuessers.filter(id => id === 'alice').length, 5);
  assert.equal(bingo.activeGuesses.length, 9);
  assert.deepEqual(Object.fromEntries(attempts), { alice: 1, bob: 1 });
});

test('deux joueurs distincts comptent chacun une partie, même sur le même nombre', async () => {
  await guess('alice', 12);
  await guess('bob', 12);

  assert.deepEqual(Object.fromEntries(attempts), { alice: 1, bob: 1 });
});

test('une proposition refusée (deux d’affilée, hors bornes) ne compte pas de partie', async () => {
  await guess('alice', 12);
  await guess('alice', 13);
  await guess('bob', 0);
  await guess('bob', 101);

  assert.deepEqual(bingo.activeGuesses, [12]);
  assert.deepEqual(Object.fromEntries(attempts), { alice: 1 });
});

test('une nouvelle partie recompte le joueur une fois', async () => {
  await guess('alice', 10);
  await guess('bob', 11);
  await guess('alice', 12);
  newGame();
  await guess('alice', 10);
  await guess('bob', 11);
  await guess('alice', 12);

  assert.deepEqual(Object.fromEntries(attempts), { alice: 2, bob: 2 });
});

test('deux premiers messages du même joueur traités en même temps ne comptent qu’une partie', async () => {
  await Promise.all([guess('alice', 21), guess('alice', 22)]);

  assert.equal(bingo.activeGuessers.filter(id => id === 'alice').length, 2);
  assert.deepEqual(Object.fromEntries(attempts), { alice: 1 });
});
