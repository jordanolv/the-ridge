import type { GamesSummary } from '../../../src/features/activity/games.types';

const HOUR = 3_600_000;
const now = Date.now();
const link = (label: string) => ({ url: 'https://discord.com/channels/@me', label });

export const SAMPLE_GAMES: GamesSummary = {
  today: new Date(now).toISOString().slice(0, 10),
  challenges: [
    {
      id: 'sample-relay',
      title: 'Vitesse en descente',
      rules: 'Filme ton compteur en descente, sans couper la vidéo.',
      unit: 'km/h',
      firstTarget: 80,
      increment: 2,
      finalTarget: 100,
      currentTarget: 88,
      streak: 4,
      totalTiers: 11,
      record: { target: 86, streak: 4, day: '2026-12-17' },
      completedDay: null,
      safeUntil: '2026-12-19',
      rewardAmount: 25,
      proofKinds: ['video', 'image'],
      cooldownDays: 3,
      resetAfterMissedDays: 2,
      recapTime: '21:00',
      proofOnlyThread: true,
      milestones: [
        { target: 84, money: 30, reachedDay: '2026-12-16' },
        { target: 92, money: 60, reachedDay: null },
        { target: 100, money: 100, reachedDay: null },
      ],
      contributors: [
        { userId: '1', name: 'Lina', tiers: 2 },
        { userId: '2', name: 'Maxence', tiers: 1 },
        { userId: '3', name: 'Sacha', tiers: 1 },
      ],
      contributorCount: 3,
      me: { status: { kind: 'open', target: 88 }, tiers: 1, earned: 55 },
      thread: link('Fil des preuves'),
    },
  ],
  daily: [
    {
      id: 'enigme',
      label: 'Énigme',
      emoji: '🧩',
      scheduledToday: true,
      phase: 'live',
      startsAt: now - 2 * HOUR,
      endsAt: now + 5 * HOUR,
      players: null,
      joined: true,
      thread: link('Ouvrir le fil'),
      enigme: {
        typeLabel: '🎭 Charade',
        maxAttempts: 3,
        solvers: [
          { name: 'Lina', usedHint: false },
          { name: 'Sacha', usedHint: true },
        ],
        me: { opened: true, attemptsUsed: 1, hintTaken: false, solved: false },
      },
    },
  ],
  week: [
    { day: '2026-12-14', game: 'bingo' },
    { day: '2026-12-15', game: 'justePrix' },
    { day: '2026-12-16', game: 'avalanche' },
    { day: '2026-12-17', game: 'bingo' },
    { day: '2026-12-18', game: 'enigme' },
    { day: '2026-12-19', game: 'justePrix' },
    { day: '2026-12-20', game: 'enigme' },
  ],
  quiz: {
    live: true,
    endsAt: now + 3 * HOUR,
    themes: [
      { name: 'Géographie', players: 6 },
      { name: 'Cinéma', players: 4 },
      { name: 'Sciences', players: 2 },
    ],
    answers: 9,
    thread: link('Ouvrir le fil'),
    me: { theme: 'Géographie', answered: true },
  },
  bets: [
    {
      id: 'sample-bet',
      title: 'Qui remporte la finale de vendredi ?',
      status: 'open',
      pot: 1250,
      options: [
        { name: 'Les Chamois', total: 800, entries: 5, odds: 1.53, winner: false },
        { name: 'Les Marmottes', total: 450, entries: 3, odds: 2.69, winner: false },
      ],
      mine: { option: 'Les Marmottes', amount: 100 },
      updatedAt: now - HOUR,
      link: link('Voir le pari'),
    },
    {
      id: 'sample-bet-closed',
      title: 'Premier sommet légendaire de la semaine',
      status: 'closed',
      pot: 600,
      options: [
        { name: 'Avant mercredi', total: 400, entries: 4, odds: 1.48, winner: true },
        { name: 'Après mercredi', total: 200, entries: 2, odds: 2.9, winner: false },
      ],
      mine: null,
      updatedAt: now - 30 * HOUR,
      link: link('Voir le pari'),
    },
  ],
  recent: [
    { game: 'bingo', name: 'Maxence', rank: 1, at: now - 26 * HOUR },
    { game: 'avalanche', name: 'Lina', rank: 1, at: now - 50 * HOUR },
    { game: 'enigme', name: 'Sacha', rank: 1, at: now - 74 * HOUR },
    { game: 'enigme', name: 'Lina', rank: 2, at: now - 74 * HOUR },
  ],
  me: {
    games: [
      { id: 'shifumi', label: 'Shifumi', emoji: '✊', wins: 6, played: 11 },
      { id: 'puissance4', label: 'Puissance 4', emoji: '🔴', wins: 2, played: 5 },
      { id: 'morpion', label: 'Morpion', emoji: '⭕', wins: 0, played: 0 },
      { id: 'battle', label: 'Battle', emoji: '⚔️', wins: 1, played: 2 },
      { id: 'bingo', label: 'Bingo', emoji: '🎯', wins: 1, played: 9 },
      { id: 'justePrix', label: 'Juste Prix', emoji: '💰', wins: 0, played: 4 },
      { id: 'avalanche', label: 'Avalanche', emoji: '🏔️', wins: 1, played: 3 },
      { id: 'enigme', label: 'Énigme', emoji: '🧩', wins: 2, played: 7 },
    ],
    quiz: { answered: 24, correct: 17, streak: 3, bestStreak: 6, weeklyCorrect: 4 },
    recentWins: [{ game: 'avalanche', name: 'Toi', rank: 1, at: now - 50 * HOUR }],
  },
};
