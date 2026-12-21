export const QUIZ_REPORT_REASON_MAX = 300;

export type QuizReportStatus = 'open' | 'corrected' | 'disabled' | 'ignored';

export interface QuizQuestionSnapshot {
  question: string;
  choices: string[];
  answer: number;
  theme: string | null;
  subtheme: string | null;
}

export interface QuizSessionQuestion {
  id: string;
  question: string;
  choices: string[];
  answer: number;
  theme?: string | null;
  subtheme?: string | null;
}

export interface QuizSessionRecord {
  sessionId: string;
  dateKey: string;
  questions: QuizSessionQuestion[];
}

export interface QuizReportRecord {
  id: string;
  guildId: string;
  sessionId: string;
  dateKey: string;
  questionId: string;
  snapshot: QuizQuestionSnapshot;
  reporterId: string;
  reason: string | null;
  status: QuizReportStatus;
  createdAt: Date;
}

export type NewQuizReport = Omit<QuizReportRecord, 'id' | 'status'>;

export interface QuizCatchUpPlan {
  choiceText: string;
  first: boolean;
  tiers: string[];
  plannedAt: Date;
  completedAt: Date | null;
  streakRestored: boolean;
  /** Le lot inclut l'expédition du palier de série. */
  streakBonus: boolean;
}

export interface QuizParticipationRecord {
  id: string;
  sessionId: string;
  dateKey: string;
  userId: string;
  questionId: string;
  choiceIndex: number;
  choiceText: string;
  isCorrect: boolean;
  isFirst: boolean;
  /** Série encore valable juste avant la réponse ; `null` quand elle n'a pas pu être lue. */
  previousStreak: number | null;
  answeredAt: Date;
  catchUp: QuizCatchUpPlan | null;
  /** Expédition de palier devenue due après coup (une veille rattrapée plus tard), versée à part. */
  milestoneTiers: string[] | null;
  milestoneCompletedAt: Date | null;
}

export type NewQuizParticipation = Omit<QuizParticipationRecord, 'id' | 'catchUp' | 'milestoneTiers' | 'milestoneCompletedAt'>;

export interface QuizQuestionOverrideRecord {
  questionId: string;
  correctChoiceText: string | null;
  disabled: boolean;
}

export interface QuizReportEntryView {
  reporterId: string;
  reporterName: string;
  reason: string | null;
  dateKey: string;
  createdAt: string;
}

export interface QuizQuestionModerationView {
  questionId: string;
  theme: string | null;
  subtheme: string | null;
  question: string;
  choices: string[];
  /** Bonne réponse enregistrée, correction comprise. */
  answer: number;
  /** Joueurs des sessions concernées ayant choisi chaque option ; `null` sans réponse enregistrée. */
  votes: number[] | null;
  disabled: boolean;
  corrected: boolean;
  openReports: number;
}

export interface QuizReportGroupView extends QuizQuestionModerationView {
  reportCount: number;
  reports: QuizReportEntryView[];
  sessions: string[];
}

export interface QuizSessionModerationView {
  sessionId: string;
  dateKey: string;
  active: boolean;
  questions: QuizQuestionModerationView[];
}

export interface QuizReportsAdminView {
  openCount: number;
  groups: QuizReportGroupView[];
  /** Derniers quiz, pour corriger ou désactiver une question sans signalement préalable. */
  sessions: QuizSessionModerationView[];
}

export interface QuizCatchUpSummary {
  participants: number;
  credited: number;
  streaksRestored: number;
  alreadyCredited: number;
  failed: number;
}

export interface QuizReportActionResult {
  action: 'corrected' | 'disabled' | 'ignored';
  closed: number;
  catchUp: QuizCatchUpSummary | null;
  view: QuizReportsAdminView;
}

export type QuizReportOutcome =
  | { ok: true; data: QuizReportActionResult }
  | { ok: false; status: number; error: string };
