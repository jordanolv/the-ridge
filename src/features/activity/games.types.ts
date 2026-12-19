import type { GameScore } from './activity.types';

export interface DiscordLink {
  url: string;
  label: string;
}

export type ChallengeMemberStatus =
  | { kind: 'open'; target: number }
  | { kind: 'pending'; day: string }
  | { kind: 'day-done'; byName: string | null }
  | { kind: 'cooldown'; eligibleFrom: string }
  | { kind: 'completed' };

export interface ChallengeMilestoneCard {
  target: number;
  money: number;
  reachedDay: string | null;
}

export interface ChallengeCard {
  id: string;
  title: string;
  rules: string;
  unit: string;
  firstTarget: number;
  increment: number;
  finalTarget: number | null;
  currentTarget: number;
  streak: number;
  /** Paliers nécessaires pour la cible finale ; `null` sans cible finale. */
  totalTiers: number | null;
  record: { target: number; streak: number; day: string } | null;
  completedDay: string | null;
  /** Dernier jour où un palier validé garde la série ; `null` si aucune remise à zéro ne menace. */
  safeUntil: string | null;
  rewardAmount: number;
  proofKinds: ('video' | 'image')[];
  cooldownDays: number;
  resetAfterMissedDays: number;
  recapTime: string;
  proofOnlyThread: boolean;
  milestones: ChallengeMilestoneCard[];
  contributors: { userId: string; name: string; tiers: number }[];
  contributorCount: number;
  me: { status: ChallengeMemberStatus; tiers: number; earned: number };
  thread: DiscordLink | null;
}

export type DailyGameId = 'bingo' | 'justePrix' | 'avalanche' | 'enigme';
export type DailyGamePhase = 'upcoming' | 'live' | 'finished' | 'idle';

export interface EnigmeLive {
  typeLabel: string;
  maxAttempts: number;
  /** Ordre d'arrivée, déjà public dans le fil ; jamais de chrono avant la révélation. */
  solvers: { name: string; usedHint: boolean }[];
  me: { opened: boolean; attemptsUsed: number; hintTaken: boolean; solved: boolean };
}

export interface DailyGameCard {
  id: DailyGameId;
  label: string;
  emoji: string;
  scheduledToday: boolean;
  phase: DailyGamePhase;
  startsAt: number | null;
  endsAt: number | null;
  players: number | null;
  joined: boolean;
  thread: DiscordLink | null;
  enigme: EnigmeLive | null;
}

export interface QuizCard {
  live: boolean;
  endsAt: number | null;
  themes: { name: string; players: number }[];
  answers: number;
  thread: DiscordLink | null;
  me: { theme: string | null; answered: boolean };
}

export interface WeekDay {
  day: string;
  game: DailyGameId | null;
}

export type BetStatus = 'open' | 'locked' | 'closed' | 'refunded';

export interface BetCard {
  id: string;
  title: string;
  status: BetStatus;
  pot: number;
  options: { name: string; total: number; entries: number; odds: number; winner: boolean }[];
  mine: { option: string; amount: number } | null;
  updatedAt: number;
  link: DiscordLink | null;
}

export interface GameResultCard {
  game: DailyGameId;
  name: string;
  rank: number;
  at: number;
}

export interface QuizStatsCard {
  answered: number;
  correct: number;
  streak: number;
  bestStreak: number;
  weeklyCorrect: number;
}

export interface GamesSummary {
  today: string;
  challenges: ChallengeCard[];
  daily: DailyGameCard[];
  week: WeekDay[];
  quiz: QuizCard | null;
  bets: BetCard[];
  recent: GameResultCard[];
  me: { games: GameScore[]; quiz: QuizStatsCard; recentWins: GameResultCard[] };
}
