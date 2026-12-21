import type {
  QuizCatchUpPlan,
  QuizParticipationRecord,
  QuizQuestionOverrideRecord,
  QuizReportRecord,
  QuizSessionRecord,
} from '../quiz-reports.types';
import type { QuizPlayerStreak, QuizReportsDeps, QuizStreakUpdate } from '../services/quiz-reports.ports';
import { QuizReportsService } from '../services/quiz-reports.service';

export interface FakePlayer extends QuizPlayerStreak {
  totalCorrect: number;
  weeklyCorrect: number;
  receipts: string[];
}

export interface QuizReportsWorld {
  sessions: QuizSessionRecord[];
  activeSessionId: string | null;
  reports: QuizReportRecord[];
  overrides: Map<string, QuizQuestionOverrideRecord>;
  participations: QuizParticipationRecord[];
  players: Map<string, FakePlayer>;
  /** userId → reçus crédités, avec les tickets versés. */
  credits: Map<string, Map<string, Record<string, number>>>;
  appliedCorrections: { questionId: string; choiceText: string }[];
  logs: string[];
  clock: { now: Date };
  failCreditFor: Set<string>;
  weeklyResetAt: Date | null;
}

export function quizReportsWorld(now = new Date('2026-12-21T20:00:00Z')): QuizReportsWorld {
  return {
    sessions: [],
    activeSessionId: null,
    reports: [],
    overrides: new Map(),
    participations: [],
    players: new Map(),
    credits: new Map(),
    appliedCorrections: [],
    logs: [],
    clock: { now },
    failCreditFor: new Set(),
    weeklyResetAt: null,
  };
}

export function fakeQuizReportsDeps(world: QuizReportsWorld): QuizReportsDeps {
  let nextId = 1;
  const override = (questionId: string) =>
    world.overrides.get(questionId) ?? { questionId, correctChoiceText: null, disabled: false };

  return {
    sessions: {
      async find(sessionId) {
        return world.sessions.find(session => session.sessionId === sessionId) ?? null;
      },
      async recent(limit) {
        return [...world.sessions].sort((a, b) => b.dateKey.localeCompare(a.dateKey)).slice(0, limit);
      },
      async activeSessionId() {
        return world.activeSessionId;
      },
    },
    reports: {
      async create(report) {
        const duplicate = world.reports.some(
          r => r.guildId === report.guildId && r.sessionId === report.sessionId && r.questionId === report.questionId && r.reporterId === report.reporterId,
        );
        if (duplicate) return 'duplicate';
        world.reports.push({ ...report, id: `report-${nextId++}`, status: 'open' });
        return 'created';
      },
      async exists(guildId, sessionId, questionId, reporterId) {
        return world.reports.some(r => r.guildId === guildId && r.sessionId === sessionId && r.questionId === questionId && r.reporterId === reporterId);
      },
      async open(guildId) {
        return world.reports.filter(r => r.guildId === guildId && r.status === 'open').map(r => ({ ...r }));
      },
      async close(guildId, questionId, status) {
        const open = world.reports.filter(r => r.guildId === guildId && r.questionId === questionId && r.status === 'open');
        for (const report of open) report.status = status;
        return open.length;
      },
    },
    overrides: {
      async all() {
        return [...world.overrides.values()];
      },
      async find(questionId) {
        return world.overrides.get(questionId) ?? null;
      },
      async setCorrectChoice(questionId, choiceText) {
        world.overrides.set(questionId, { ...override(questionId), correctChoiceText: choiceText });
      },
      async disable(questionId) {
        world.overrides.set(questionId, { ...override(questionId), disabled: true });
      },
    },
    participations: {
      async record(participation) {
        if (world.participations.some(p => p.sessionId === participation.sessionId && p.userId === participation.userId)) return;
        world.participations.push({ ...participation, id: `participation-${nextId++}`, catchUp: null, milestoneTiers: null, milestoneCompletedAt: null });
      },
      async forQuestion(sessionIds, questionId) {
        return world.participations
          .filter(p => sessionIds.includes(p.sessionId) && p.questionId === questionId)
          .map(p => ({ ...p, catchUp: p.catchUp ? { ...p.catchUp } : null }));
      },
      async planCatchUp(id, plan: QuizCatchUpPlan) {
        const participation = world.participations.find(p => p.id === id);
        if (!participation) return null;
        participation.catchUp ??= { ...plan };
        return { ...participation.catchUp };
      },
      async completeCatchUp(id, completedAt, streakRestored) {
        const plan = world.participations.find(p => p.id === id)?.catchUp;
        if (plan && !plan.completedAt) Object.assign(plan, { completedAt, streakRestored });
      },
      async planBonus(id, tiers) {
        const participation = world.participations.find(p => p.id === id);
        if (!participation) return null;
        participation.milestoneTiers ??= [...tiers];
        return [...participation.milestoneTiers];
      },
      async completeBonus(id, completedAt) {
        const participation = world.participations.find(p => p.id === id);
        if (participation && !participation.milestoneCompletedAt) participation.milestoneCompletedAt = completedAt;
      },
      async history(userId) {
        return world.participations
          .filter(p => p.userId === userId)
          .sort((a, b) => a.dateKey.localeCompare(b.dateKey))
          .map(p => ({ ...p, catchUp: p.catchUp ? { ...p.catchUp } : null }));
      },
      async answeredAfter(userId, dateKey) {
        return world.participations.some(p => p.userId === userId && p.dateKey > dateKey);
      },
    },
    players: {
      async get(userId) {
        const player = world.players.get(userId);
        return player
          ? {
              streak: player.streak,
              bestStreak: player.bestStreak,
              lastCorrectAt: player.lastCorrectAt,
              lastAnsweredAt: player.lastAnsweredAt,
              weeklyResetAt: player.weeklyResetAt,
            }
          : null;
      },
      async applyCatchUp(userId, receipt, expected, update: QuizStreakUpdate) {
        const player = world.players.get(userId);
        if (!player) return 'missing';
        if (player.receipts.includes(receipt)) return 'already';
        const sameDate = (a: Date | null, b: Date | null) => a?.getTime() === b?.getTime();
        if (player.streak !== expected.streak || !sameDate(player.lastCorrectAt, expected.lastCorrectAt) || !sameDate(player.lastAnsweredAt, expected.lastAnsweredAt) || !sameDate(player.weeklyResetAt, expected.weeklyResetAt)) {
          return 'conflict';
        }
        player.streak = update.streak;
        player.bestStreak = update.bestStreak;
        if (update.lastCorrectAt) player.lastCorrectAt = update.lastCorrectAt;
        player.totalCorrect += 1;
        player.weeklyCorrect += update.weeklyCorrect;
        player.receipts.push(receipt);
        return 'applied';
      },
    },
    rewards: {
      rollTier: () => 'sentier',
      async credit(userId, receipt, tickets) {
        if (world.failCreditFor.has(userId)) throw new Error('Mongo indisponible');
        const receipts = world.credits.get(userId) ?? new Map();
        if (!receipts.has(receipt)) receipts.set(receipt, tickets);
        world.credits.set(userId, receipts);
      },
    },
    snapshots: {
      async applyCorrection(questionId, choiceText) {
        world.appliedCorrections.push({ questionId, choiceText });
      },
      async weeklyResetAt() {
        return world.weeklyResetAt;
      },
    },
    memberName: userId => (userId === 'ada' ? 'Ada' : null),
    log: async message => {
      world.logs.push(message);
    },
    now: () => world.clock.now,
  };
}

export const QUIZ_TEST_REVEAL_HOUR = 22;

export function fakeQuizReportsService(world = quizReportsWorld()): { world: QuizReportsWorld; service: QuizReportsService } {
  return { world, service: new QuizReportsService(fakeQuizReportsDeps(world), { revealHour: QUIZ_TEST_REVEAL_HOUR }) };
}
