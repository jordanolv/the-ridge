import type { ChallengeRecord, ProofRecord, RelayContribution } from '../../features/challenges/challenge.types';
import { closureFor, finalPlan, isCompleted, lastSafeDay, memberTotals } from '../../features/challenges/services/relay.rules';

export type { ChallengeRecord, ProofRecord, RelayContribution };

export type OverviewGameId = 'bingo' | 'justePrix' | 'avalanche' | 'enigme';

export interface EnigmeOverview {
  activeThreadId?: string;
  riddleType?: string;
  startedAt?: Date;
  endsAt?: Date;
  nextSpawnAt?: Date;
  /** Sans `at` ni `durationMs` : l'heure de résolution et le chrono restent secrets jusqu'à la révélation. */
  solvers: { userId: string; usedHint: boolean }[];
  me: { opened: boolean; attemptsUsed: number; hintTaken: boolean };
}

/** Les secrets des jeux (nombre à trouver, propositions, numéros choisis) n'entrent jamais ici : seulement qui joue. */
export interface BingoOverview {
  activeThreadId?: string;
  running: boolean;
  activeStartedAt?: Date;
  guessers: string[];
  nextSpawnAt?: Date;
}

export interface JustePrixOverview {
  activeThreadId?: string;
  activeEndsAt?: Date;
  guessers: string[];
  nextSpawnAt?: Date;
}

export interface AvalancheOverview {
  activeThreadId?: string;
  players: string[];
  registrationEndsAt?: Date;
}

export interface QuizOverview {
  enabled: boolean;
  activeUntil?: Date;
  activeQuestions: { id: string; theme?: string }[];
  activeThemeChoices: Record<string, string>;
  activeAnswers: Record<string, number>;
}

export interface BetOverview {
  id: string;
  title: string;
  status: string;
  channelId: string;
  messageId: string;
  options: { name: string; totalAmount: number; entryCount: number }[];
  entries: { userId: string; optionIndex: number; amount: number }[];
  winnerIndex?: number;
  rakePercent: number;
  updatedAt: Date;
}

export interface ResultOverview {
  game: OverviewGameId;
  userId: string;
  rank: number;
  at: Date;
}

export interface GamesOverviewSnapshot {
  now: Date;
  today: string;
  guildId: string;
  userId: string;
  challenges: ChallengeRecord[];
  myProofs: ProofRecord[];
  arcade: {
    enigme: EnigmeOverview | null;
    bingo: BingoOverview | null;
    justePrix: JustePrixOverview | null;
    avalanche: AvalancheOverview | null;
  };
  enigmeTypeLabels: Record<string, string>;
  enigmeMaxAttempts: number;
  threads: Partial<Record<OverviewGameId | 'quiz', string>>;
  week: { days: string[]; games: Record<string, OverviewGameId> };
  quiz: QuizOverview | null;
  bets: BetOverview[];
  results: ResultOverview[];
  myResults: ResultOverview[];
  account: { arcade?: object; quiz?: Partial<{ streak: number; bestStreak: number; totalCorrect: number; totalAnswered: number; weeklyCorrect: number }> } | null;
  names: ReadonlyMap<string, string>;
  odds: (bet: BetOverview, optionIndex: number) => number;
}

export type RelayMemberStatus =
  | { kind: 'open'; target: number }
  | { kind: 'pending'; day: string }
  | { kind: 'day-done'; byName: string | null }
  | { kind: 'cooldown'; eligibleFrom: string }
  | { kind: 'completed' };

export interface RelaySummary {
  totalTiers: number | null;
  safeUntil: string | null;
  totals: { userId: string; tiers: number; earned: number }[];
  status: RelayMemberStatus;
}

const PLAYER = 'Joueur';

export function summarizeRelay(
  challenge: ChallengeRecord,
  myProofs: ProofRecord[],
  context: { userId: string; today: string; names: ReadonlyMap<string, string> },
): RelaySummary {
  const { state } = challenge;
  const totals = memberTotals(challenge.contributions, challenge.milestoneAwards);

  let status: RelayMemberStatus;
  if (isCompleted(state)) {
    status = { kind: 'completed' };
  } else {
    const pending = myProofs
      .filter(p => p.challengeId === challenge.id && (p.status === 'pending' || p.status === 'validating'))
      .sort((a, b) => a.day.localeCompare(b.day));
    if (pending.length) {
      status = { kind: 'pending', day: pending[0].day };
    } else {
      const closure = closureFor(challenge, state, challenge.contributions, { userId: context.userId, day: context.today });
      if (closure?.status === 'ineligible') status = { kind: 'cooldown', eligibleFrom: closure.eligibleFrom };
      else if (closure?.reason === 'completed') status = { kind: 'completed' };
      else if (closure?.reason === 'day-done') {
        const by = challenge.contributions.find(c => c.day === state.lastValidatedDay)?.userId;
        status = { kind: 'day-done', byName: by ? context.names.get(by) ?? PLAYER : null };
      } else {
        status = { kind: 'open', target: state.currentTarget };
      }
    }
  }

  return {
    totalTiers: finalPlan(challenge)?.tiers ?? null,
    safeUntil: lastSafeDay(challenge, state),
    totals,
    status,
  };
}
