import type { ChallengeRecord, ProofRecord, RelayContribution } from '../../challenges/challenge.types';
import type { GamesSnapshot } from '../services/activity-games';

export const GUILD_ID = '111111111111111111';
export const TODAY = '2026-12-18';
export const NOW = new Date('2026-12-18T14:00:00+01:00');

export const SECRETS = {
  riddleQuestion: 'Mon premier est un animal qui miaule',
  riddleAnswer: 'chapeau',
  riddleHint: 'Ça se porte sur la tête',
  bingoTarget: 918_273_645,
  justePrixGuess: 564_738_291,
  avalancheNumber: 192_837_465,
  quizQuestion: 'Quelle est la capitale de la Mongolie ?',
  quizChoice: 'Oulan-Bator',
  proofAttachment: 'https://cdn.discordapp.com/attachments/preuve-privee.mp4',
  hiddenBettor: 'parieur-discret',
  chronoMs: 754_321_987,
};

const reward = (amount: number, status: 'paid' | 'pending' = 'paid') => ({ amount, status, claimedAt: null, paidAt: null, error: null });

const contribution = (userId: string, day: string, target: number): RelayContribution => ({
  proofId: `proof-${userId}-${day}`,
  userId,
  day,
  target,
  reviewerId: 'admin',
  validatedAt: new Date(`${day}T20:00:00Z`),
  reward: reward(25),
});

export function relay(overrides: Partial<ChallengeRecord> = {}): ChallengeRecord {
  return {
    id: 'relay-1',
    kind: 'daily-relay',
    revision: 4,
    title: 'Vitesse en descente',
    rules: 'Filme ton compteur.',
    unit: 'km/h',
    firstTarget: 80,
    finalTarget: 90,
    increment: 2,
    resetAfterMissedDays: 2,
    playerCooldownDays: 3,
    proofKinds: ['video', 'image'],
    recapTime: '21:00',
    rewardAmount: 25,
    allowSelfValidation: false,
    validatorRoleId: null,
    milestones: [
      { target: 82, reward: { money: 30 } },
      { target: 88, reward: { money: 60 } },
    ],
    proofOnlyThread: true,
    status: 'published',
    state: {
      currentTarget: 86,
      streak: 3,
      recordTarget: 84,
      recordStreak: 3,
      recordDay: '2026-12-17',
      lastValidatedDay: '2026-12-17',
      lastResetDay: null,
      completedDay: null,
      resetUndo: null,
      missedDaysFrom: null,
    },
    contributions: [
      contribution('alice', '2026-12-15', 80),
      contribution('bob', '2026-12-16', 82),
      contribution('carol', '2026-12-17', 84),
    ],
    milestoneAwards: [
      {
        target: 82,
        day: '2026-12-16',
        proofId: 'proof-bob-2026-12-16',
        reachedAt: new Date('2026-12-16T20:00:00Z'),
        recapDay: '2026-12-16',
        payouts: [
          { userId: 'alice', reward: reward(30) },
          { userId: 'bob', reward: reward(30) },
        ],
      },
    ],
    recap: { day: '2026-12-17', status: 'posted', claimedAt: null, messageId: 'recap', final: false },
    voidedLocks: [],
    publishLeaseUntil: null,
    publishedAt: new Date('2026-12-14T10:00:00Z'),
    closedAt: null,
    discord: { channelId: '444444444444444444', headerMessageId: 'header', threadId: '555555555555555555', headerSyncedRevision: 4, headerInvalidations: 0, lastError: null },
    createdAt: new Date('2026-12-14T09:00:00Z'),
    ...overrides,
  };
}

export function proof(userId: string, status: ProofRecord['status'], day = TODAY): ProofRecord {
  return {
    id: `p-${userId}-${status}`,
    challengeId: 'relay-1',
    threadId: '555555555555555555',
    messageId: '999999999999999999',
    userId,
    postedAt: NOW,
    day,
    attachments: [{ url: SECRETS.proofAttachment, name: 'preuve.mp4', kind: 'video' }],
    status,
    reason: null,
    eligibleFrom: null,
    target: null,
    reviewerId: null,
    reviewedAt: null,
    lockedAt: null,
    lockToken: null,
    cardMessageId: null,
    cardSynced: true,
  };
}

const NAMES = new Map([
  ['alice', 'Alice'],
  ['bob', 'Bob'],
  ['carol', 'Carol'],
  ['dave', 'Dave'],
]);

export function snapshot(overrides: Partial<GamesSnapshot> = {}): GamesSnapshot {
  return {
    now: NOW,
    today: TODAY,
    guildId: GUILD_ID,
    userId: 'alice',
    challenges: [relay()],
    myProofs: [],
    arcade: {
      enigme: {
        activeThreadId: '666666666666666666',
        riddleType: 'charade',
        startedAt: new Date('2026-12-18T12:00:00+01:00'),
        endsAt: new Date('2026-12-18T21:00:00+01:00'),
        solvers: [
          { userId: 'bob', usedHint: false },
          { userId: 'carol', usedHint: true },
        ],
        me: { opened: true, attemptsUsed: 1, hintTaken: false },
      },
      bingo: { running: false, guessers: [], nextSpawnAt: new Date('2026-12-19T12:00:00+01:00') },
      justePrix: { guessers: [] },
      avalanche: { players: [] },
    },
    enigmeTypeLabels: { charade: '🎭 Charade' },
    enigmeMaxAttempts: 3,
    threads: { enigme: '666666666666666666', quiz: '777777777777777777' },
    week: {
      days: ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'],
      games: { '2026-12-17': 'bingo', '2026-12-18': 'enigme', '2026-12-19': 'avalanche' },
    },
    quiz: {
      enabled: true,
      activeUntil: new Date('2026-12-18T19:00:00+01:00'),
      activeQuestions: [
        { id: 'q-geo', theme: 'Géographie' },
        { id: 'q-cine', theme: 'Cinéma' },
      ],
      activeThemeChoices: { alice: 'q-geo', bob: 'q-geo', carol: 'q-cine' },
      activeAnswers: { bob: 2 },
    },
    bets: [
      {
        id: 'bet-open',
        title: 'Qui gagne la finale ?',
        status: 'open',
        channelId: '888888888888888888',
        messageId: '121212121212121212',
        options: [
          { name: 'Rouge', totalAmount: 300, entryCount: 2 },
          { name: 'Bleu', totalAmount: 100, entryCount: 1 },
        ],
        entries: [
          { userId: 'alice', optionIndex: 0, amount: 100 },
          { userId: SECRETS.hiddenBettor, optionIndex: 0, amount: 200 },
          { userId: 'dave', optionIndex: 1, amount: 100 },
        ],
        rakePercent: 5,
        updatedAt: new Date('2026-12-18T10:00:00Z'),
      },
    ],
    results: [
      { game: 'bingo', userId: 'dave', rank: 1, at: new Date('2026-12-17T13:00:00+01:00') },
      { game: 'enigme', userId: 'bob', rank: 1, at: new Date('2026-12-16T21:00:00+01:00') },
    ],
    myResults: [],
    account: { arcade: { shifumi: { wins: 2, losses: 1 }, enigme: { wins: 1, attempts: 4 } }, quiz: { totalAnswered: 10, totalCorrect: 7, streak: 2, bestStreak: 5, weeklyCorrect: 3 } },
    names: NAMES,
    odds: (bet, index) => {
      const pot = bet.options.reduce((sum, o) => sum + o.totalAmount, 0);
      const mine = bet.options[index].totalAmount;
      return mine === 0 || mine === pot ? 1 : 1 + ((pot - mine) * (1 - bet.rakePercent / 100)) / mine;
    },
    ...overrides,
  };
}
