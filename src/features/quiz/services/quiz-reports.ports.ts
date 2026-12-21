import type {
  NewQuizParticipation,
  NewQuizReport,
  QuizCatchUpPlan,
  QuizParticipationRecord,
  QuizQuestionOverrideRecord,
  QuizReportRecord,
  QuizReportStatus,
  QuizSessionRecord,
} from '../quiz-reports.types';

export interface QuizSessionStore {
  find(sessionId: string): Promise<QuizSessionRecord | null>;
  recent(limit: number): Promise<QuizSessionRecord[]>;
  activeSessionId(): Promise<string | null>;
}

export interface QuizReportStore {
  create(report: NewQuizReport): Promise<'created' | 'duplicate'>;
  exists(guildId: string, sessionId: string, questionId: string, reporterId: string): Promise<boolean>;
  open(guildId: string): Promise<QuizReportRecord[]>;
  close(guildId: string, questionId: string, status: Exclude<QuizReportStatus, 'open'>, actorId: string, at: Date): Promise<number>;
}

export interface QuizOverrideStore {
  all(): Promise<QuizQuestionOverrideRecord[]>;
  find(questionId: string): Promise<QuizQuestionOverrideRecord | null>;
  setCorrectChoice(questionId: string, choiceText: string, actorId: string): Promise<void>;
  disable(questionId: string, actorId: string): Promise<void>;
}

export interface QuizParticipationStore {
  record(participation: NewQuizParticipation): Promise<void>;
  forQuestion(sessionIds: string[], questionId: string): Promise<QuizParticipationRecord[]>;
  /** Fige le plan de rattrapage s'il n'existe pas encore ; rend le plan enregistré, nouveau ou ancien. */
  planCatchUp(id: string, plan: QuizCatchUpPlan): Promise<QuizCatchUpPlan | null>;
  completeCatchUp(id: string, completedAt: Date, streakRestored: boolean): Promise<void>;
  /** Fige l'expédition de palier due après coup ; rend celle déjà figée le cas échéant. */
  planBonus(id: string, tiers: string[]): Promise<string[] | null>;
  completeBonus(id: string, completedAt: Date): Promise<void>;
  answeredAfter(userId: string, dateKey: string): Promise<boolean>;
  history(userId: string): Promise<QuizParticipationRecord[]>;
}

export type {
  QuizStreakState as QuizPlayerStreak,
  QuizStreakChange as QuizStreakUpdate,
  QuizCatchUpWrite,
} from '../../../shared/games/quiz-player-stats';
import type { QuizCatchUpWrite, QuizStreakChange, QuizStreakState } from '../../../shared/games/quiz-player-stats';

export interface QuizPlayerStatsStore {
  get(userId: string): Promise<QuizStreakState | null>;
  /** Écrit la série et le reçu ensemble, seulement si la série lue n'a pas bougé et que le reçu est absent. */
  applyCatchUp(userId: string, receipt: string, expected: QuizStreakState, update: QuizStreakChange): Promise<QuizCatchUpWrite>;
}

export interface QuizCatchUpRewards {
  rollTier(): string;
  /** Idempotent par reçu : un rejeu ne verse rien de plus. */
  credit(userId: string, receipt: string, tickets: Record<string, number>): Promise<void>;
}

export interface QuizSnapshotsGateway {
  /** Reporte la correction sur le quiz en cours et sur le dernier quiz révélé. */
  applyCorrection(questionId: string, choiceText: string): Promise<void>;
  weeklyResetAt(): Promise<Date | null>;
}

export interface QuizReportsDeps {
  sessions: QuizSessionStore;
  reports: QuizReportStore;
  overrides: QuizOverrideStore;
  participations: QuizParticipationStore;
  players: QuizPlayerStatsStore;
  rewards: QuizCatchUpRewards;
  snapshots: QuizSnapshotsGateway;
  memberName(userId: string): string | null;
  log(message: string, level?: 'info' | 'warning'): Promise<void>;
  now(): Date;
}
