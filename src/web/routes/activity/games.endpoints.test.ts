import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import express from 'express';
import type { BotClient } from '../../../bot/client';
import { AvalancheRepository } from '../../../features/arcade/avalanche/repositories/avalanche.repository';
import { BingoRepository } from '../../../features/arcade/bingo/repositories/bingo.repository';
import { EnigmeRepository } from '../../../features/arcade/enigme/repositories/enigme.repository';
import { JustePrixRepository } from '../../../features/arcade/juste-prix/repositories/juste-prix.repository';
import { GameResultRepository } from '../../../features/arcade/results/repositories/game-result.repository';
import { ArcadeScheduleService } from '../../../features/arcade/schedule/services/arcade-schedule.service';
import { BetRepository } from '../../../features/bet/repositories/bet.repository';
import { ChallengeRepository } from '../../../features/challenges/repositories/challenge.repository';
import { ChallengeProofRepository } from '../../../features/challenges/repositories/challenge-proof.repository';
import { GamesForumService } from '../../../features/discord/services/games-forum.service';
import { QuizConfigRepository } from '../../../features/quiz/repositories/quiz-config.repository';
import { UserRepository } from '../../../features/user/services/user.repository';
import { UserService } from '../../../features/user/services/user.service';
import { realFetch, stubDiscordIdentity } from '../../../features/activity/testing/activity-fakes';
import { GUILD_ID, proof, relay, SECRETS } from '../../../features/activity/testing/games-fixtures';
import type { GamesSummary } from '../../../features/activity/games.types';
import gamesEndpoints from './games.endpoints';

const CHALLENGES = '444444444444444444';
const ENIGME_THREAD = '666666666666666666';
const PUBLIC_BETS = '888888888888888888';
const STAFF = '999999999999999990';

process.env.GUILD_ID = GUILD_ID;
stubDiscordIdentity();

const visibleTo = (channelId: string, userId: string) => channelId !== STAFF || userId === 'bob';

const client = {
  guilds: {
    cache: new Map([
      [
        GUILD_ID,
        {
          members: { fetch: async (id: string) => ({ id }) },
          channels: {
            cache: new Map(
              [CHALLENGES, ENIGME_THREAD, PUBLIC_BETS, STAFF].map(id => [id, { permissionsFor: (member: { id: string }) => ({ has: () => visibleTo(id, member.id) }) }]),
            ),
            fetch: async () => null,
          },
        },
      ],
    ]),
  },
} as unknown as BotClient;

const inOneHour = new Date(Date.now() + 3_600_000);

function stubDatabase(): void {
  ChallengeRepository.list = async () => [relay(), relay({ id: 'draft', status: 'draft' })];
  ChallengeProofRepository.listByChallenge = async () => [proof('alice', 'pending'), proof('bob', 'pending')];

  EnigmeRepository.get = async () =>
    ({
      activeThreadId: ENIGME_THREAD,
      riddle: { type: 'charade', question: SECRETS.riddleQuestion, answers: [SECRETS.riddleAnswer], hint: SECRETS.riddleHint },
      startedAt: new Date(Date.now() - 3_600_000),
      endsAt: inOneHour,
      revealedAt: { alice: new Date(Date.now() - 600_000), bob: new Date(Date.now() - 1_800_000) },
      hintedAt: { carol: new Date() },
      attempts: { alice: 1, bob: 1, carol: 2 },
      solvers: [
        { userId: 'bob', at: new Date(), durationMs: SECRETS.chronoMs, usedHint: false },
        { userId: 'carol', at: new Date(), durationMs: SECRETS.chronoMs + 1, usedHint: true },
      ],
    }) as never;
  BingoRepository.get = async () => ({ activeThreadId: ENIGME_THREAD, activeTarget: SECRETS.bingoTarget, activeGuessers: ['bob'], activeGuesses: [SECRETS.bingoTarget - 1] }) as never;
  JustePrixRepository.get = async () => ({ activeThreadId: ENIGME_THREAD, activeEndsAt: inOneHour, activeTarget: SECRETS.bingoTarget, guesses: { bob: { value: SECRETS.justePrixGuess, at: new Date() } } }) as never;
  AvalancheRepository.get = async () =>
    ({
      activeThreadId: ENIGME_THREAD,
      players: { carol: SECRETS.avalancheNumber },
      registrationEndsAt: inOneHour,
      eliminationTimes: [new Date(inOneHour.getTime() + 777_777)],
    }) as never;
  QuizConfigRepository.get = async () =>
    ({
      enabled: true,
      activeUntil: inOneHour,
      activeQuestions: [{ id: 'q1', question: SECRETS.quizQuestion, choices: ['A', SECRETS.quizChoice], answer: 1, explanation: SECRETS.quizChoice, theme: 'Géographie' }],
      activeThemeChoices: { alice: 'q1' },
      activeAnswers: { alice: 1 },
      firstCorrectByQuestion: { q1: 'alice' },
    }) as never;
  GamesForumService.getConfig = async () => ({ enigmeThreadId: ENIGME_THREAD, quizThreadId: STAFF }) as never;
  ArcadeScheduleService.getCurrentWeek = async () => ({ days: [], games: {} });

  BetRepository.listCurrentAndSettledSince = async () =>
    [
      {
        _id: 'b1',
        title: 'Finale',
        status: 'open',
        channelId: PUBLIC_BETS,
        messageId: '1',
        options: [{ name: 'Rouge', totalAmount: 300, entryCount: 2 }, { name: 'Bleu', totalAmount: 0, entryCount: 0 }],
        entries: [{ userId: 'alice', optionIndex: 0, amount: 100 }, { userId: SECRETS.hiddenBettor, optionIndex: 0, amount: 200 }],
        rakePercent: 5,
        updatedAt: new Date(),
      },
      { _id: 'b2', title: 'Pari du staff', status: 'open', channelId: STAFF, messageId: '2', options: [], entries: [], rakePercent: 5, updatedAt: new Date() },
      ...Array.from({ length: 12 }, (_, i) => ({
        _id: `staff-closed-${i}`,
        title: `Pari staff ${i}`,
        status: 'closed',
        channelId: STAFF,
        messageId: String(100 + i),
        options: [],
        entries: [],
        rakePercent: 5,
        updatedAt: new Date(Date.now() - i * 60_000),
      })),
      {
        _id: 'b3',
        title: 'Ancien pari public',
        status: 'closed',
        channelId: PUBLIC_BETS,
        messageId: '3',
        options: [{ name: 'Oui', totalAmount: 100, entryCount: 1 }],
        entries: [],
        winnerIndex: 0,
        rakePercent: 5,
        updatedAt: new Date(Date.now() - 86_400_000),
      },
    ] as never;
  GameResultRepository.latest = async () => [];
  UserService.getUserByDiscordId = async () => null;
  UserRepository.prototype.namesOf = async (ids: string[]) => new Map(ids.map(id => [id, id.toUpperCase()]));
}

async function server() {
  stubDatabase();
  const app = express();
  const router = express.Router();
  gamesEndpoints(router, { client });
  app.use(router);
  const listening = app.listen(0);
  await new Promise(resolve => listening.once('listening', resolve));
  const base = `http://127.0.0.1:${(listening.address() as AddressInfo).port}`;
  const games = async (token: string) => {
    const response = await realFetch(`${base}/api/activity/games`, { headers: { Authorization: `Bearer ${token}` } });
    const text = await response.text();
    return { status: response.status, cache: response.headers.get('cache-control'), text, body: response.status === 200 ? (JSON.parse(text) as GamesSummary) : null };
  };
  return { games, close: () => listening.close() };
}

test('sans jeton Discord valide : 401, aucune donnée', async () => {
  const { games, close } = await server();
  try {
    const response = await games('faux');
    assert.equal(response.status, 401);
    assert.ok(!response.text.includes('Vitesse'));
  } finally {
    close();
  }
});

test('aucune réponse, indice, chrono, mise d’autrui ni pièce jointe de preuve ne sort de l’API', async () => {
  const { games, close } = await server();
  try {
    const { status, cache, text, body } = await games('jeton-alice');
    assert.equal(status, 200);
    assert.equal(cache, 'no-store');
    for (const secret of [
      SECRETS.riddleQuestion,
      SECRETS.riddleAnswer,
      SECRETS.riddleHint,
      String(SECRETS.chronoMs),
      String(SECRETS.bingoTarget),
      String(SECRETS.bingoTarget - 1),
      String(SECRETS.justePrixGuess),
      String(SECRETS.avalancheNumber),
      SECRETS.quizQuestion,
      SECRETS.quizChoice,
      SECRETS.proofAttachment,
      SECRETS.hiddenBettor,
      String(inOneHour.getTime() + 777_777),
    ]) {
      assert.ok(!text.includes(secret), `fuite : ${secret}`);
    }
    assert.ok(!/durationMs|revealedAt|hintedAt|attachments|lockToken|reviewerId/.test(text));

    const enigme = body!.daily.find(game => game.id === 'enigme')!;
    assert.deepEqual(enigme.enigme?.me, { opened: true, attemptsUsed: 1, hintTaken: false, solved: false });
    assert.deepEqual(enigme.enigme?.solvers, [
      { name: 'BOB', usedHint: false },
      { name: 'CAROL', usedHint: true },
    ]);
    assert.deepEqual(body!.challenges[0].me.status, { kind: 'pending', day: proof('alice', 'pending').day });
  } finally {
    close();
  }
});

test('droits : un pari, un quiz ou un jeu d’un salon que le membre ne voit pas reste caché', async () => {
  const { games, close } = await server();
  try {
    BingoRepository.get = async () => ({ activeThreadId: STAFF, activeTarget: SECRETS.bingoTarget, activeGuessers: ['bob'] }) as never;
    GamesForumService.getConfig = async () => ({ enigmeThreadId: ENIGME_THREAD, bingoThreadId: STAFF, quizThreadId: STAFF }) as never;
    const allResults = [
      ...Array.from({ length: 8 }, (_, i) => ({ game: 'bingo' as const, userId: i < 5 ? 'alice' : 'bob', rank: 1, at: new Date(Date.now() - i * 60_000) })),
      { game: 'enigme' as const, userId: 'alice', rank: 1, at: new Date(Date.now() - 86_400_000) },
    ];
    GameResultRepository.latest = async (limit, userId, allowedGames) => {
      const visible = allowedGames ? new Set(allowedGames) : null;
      return allResults
        .filter(r => (!userId || r.userId === userId) && (!visible || visible.has(r.game)))
        .slice(0, limit) as never;
    };

    const alice = (await games('jeton-alice')).body!;
    assert.deepEqual(alice.bets.map(bet => bet.title), ['Finale', 'Ancien pari public']);
    assert.equal(alice.quiz, null);
    assert.equal(alice.challenges.length, 1);
    assert.deepEqual(alice.recent.map(r => r.game), ['enigme']);
    assert.deepEqual(alice.me.recentWins.map(r => r.game), ['enigme']);

    const bob = (await games('jeton-bob')).body!;
    assert.deepEqual(bob.bets.slice(0, 2).map(bet => bet.title), ['Finale', 'Pari du staff']);
    assert.equal(bob.bets.length, 12);
    assert.equal(bob.quiz?.live, true);
    assert.equal(bob.quiz?.thread?.url, `https://discord.com/channels/${GUILD_ID}/${STAFF}`);
    assert.deepEqual(bob.challenges[0].me.status.kind, 'pending');
    assert.equal(bob.recent.length, 8);
    assert.ok(bob.recent.every(r => r.game === 'bingo'));
  } finally {
    close();
  }
});
