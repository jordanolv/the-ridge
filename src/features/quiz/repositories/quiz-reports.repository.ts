import UserModel from '../../user/models/user.model';
import QuizParticipationModel from '../models/quiz-participation.model';
import QuizQuestionOverrideModel from '../models/quiz-question-override.model';
import QuizQuestionReportModel from '../models/quiz-question-report.model';
import type {
  QuizOverrideStore,
  QuizParticipationStore,
  QuizPlayerStatsStore,
  QuizPlayerStreak,
  QuizReportStore,
} from '../services/quiz-reports.ports';
import type { QuizQuestionOverrides } from '../services/quiz-question-overrides';
import type { QuizCatchUpPlan, QuizParticipationRecord, QuizQuestionOverrideRecord, QuizReportRecord } from '../quiz-reports.types';

const isDuplicateKey = (error: unknown) => (error as { code?: number })?.code === 11000;

function toReport(doc: any): QuizReportRecord {
  return {
    id: String(doc._id),
    guildId: doc.guildId,
    sessionId: doc.sessionId,
    dateKey: doc.dateKey,
    questionId: doc.questionId,
    snapshot: {
      question: doc.snapshot.question,
      choices: doc.snapshot.choices ?? [],
      answer: doc.snapshot.answer,
      theme: doc.snapshot.theme ?? null,
      subtheme: doc.snapshot.subtheme ?? null,
    },
    reporterId: doc.reporterId,
    reason: doc.reason ?? null,
    status: doc.status,
    createdAt: new Date(doc.createdAt),
  };
}

function toPlan(raw: any): QuizCatchUpPlan | null {
  if (!raw) return null;
  return {
    choiceText: raw.choiceText,
    first: raw.first === true,
    tiers: raw.tiers ?? [],
    plannedAt: new Date(raw.plannedAt),
    completedAt: raw.completedAt ? new Date(raw.completedAt) : null,
    streakRestored: raw.streakRestored === true,
  };
}

function toParticipation(doc: any): QuizParticipationRecord {
  return {
    id: String(doc._id),
    sessionId: doc.sessionId,
    dateKey: doc.dateKey,
    userId: doc.userId,
    questionId: doc.questionId,
    choiceIndex: doc.choiceIndex,
    choiceText: doc.choiceText,
    isCorrect: doc.isCorrect,
    isFirst: doc.isFirst === true,
    previousStreak: typeof doc.previousStreak === 'number' ? doc.previousStreak : null,
    answeredAt: new Date(doc.answeredAt),
    catchUp: toPlan(doc.catchUp),
  };
}

const toOverride = (doc: any): QuizQuestionOverrideRecord => ({
  questionId: doc.questionId,
  correctChoiceText: doc.correctChoiceText ?? null,
  disabled: doc.disabled === true,
});

export const quizReportStore: QuizReportStore = {
  async create(report) {
    try {
      await QuizQuestionReportModel.create({ ...report, status: 'open' });
      return 'created';
    } catch (error) {
      if (isDuplicateKey(error)) return 'duplicate';
      throw error;
    }
  },
  async exists(guildId, sessionId, questionId, reporterId) {
    return Boolean(await QuizQuestionReportModel.exists({ guildId, sessionId, questionId, reporterId }));
  },
  async open(guildId) {
    return (await QuizQuestionReportModel.find({ guildId, status: 'open' }).lean()).map(toReport);
  },
  async close(guildId, questionId, status, actorId, at) {
    const result = await QuizQuestionReportModel.updateMany(
      { guildId, questionId, status: 'open' },
      { $set: { status, resolvedAt: at, resolvedBy: actorId } },
    );
    return result.modifiedCount;
  },
};

export const quizOverrideStore: QuizOverrideStore = {
  async all() {
    return (await QuizQuestionOverrideModel.find().lean()).map(toOverride);
  },
  async find(questionId) {
    const doc = await QuizQuestionOverrideModel.findOne({ questionId }).lean();
    return doc ? toOverride(doc) : null;
  },
  async setCorrectChoice(questionId, choiceText, actorId) {
    await QuizQuestionOverrideModel.updateOne(
      { questionId },
      { $set: { correctChoiceText: choiceText, updatedBy: actorId } },
      { upsert: true },
    );
  },
  async disable(questionId, actorId) {
    await QuizQuestionOverrideModel.updateOne({ questionId }, { $set: { disabled: true, updatedBy: actorId } }, { upsert: true });
  },
};

export const quizParticipationStore: QuizParticipationStore = {
  async record(participation) {
    try {
      await QuizParticipationModel.updateOne(
        { sessionId: participation.sessionId, userId: participation.userId },
        { $setOnInsert: { ...participation, catchUp: null } },
        { upsert: true },
      );
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
    }
  },
  async forQuestion(sessionIds, questionId) {
    if (!sessionIds.length) return [];
    return (await QuizParticipationModel.find({ sessionId: { $in: sessionIds }, questionId }).lean()).map(toParticipation);
  },
  async planCatchUp(id, plan) {
    const doc = await QuizParticipationModel.findOneAndUpdate(
      { _id: id, catchUp: null },
      { $set: { catchUp: plan } },
      { new: true },
    ).lean();
    if (doc) return toPlan(doc.catchUp);
    const existing = await QuizParticipationModel.findById(id).lean();
    return existing ? toPlan(existing.catchUp) : null;
  },
  async completeCatchUp(id, completedAt, streakRestored) {
    await QuizParticipationModel.updateOne(
      { _id: id, 'catchUp.completedAt': null },
      { $set: { 'catchUp.completedAt': completedAt, 'catchUp.streakRestored': streakRestored } },
    );
  },
  async answeredAfter(userId, dateKey) {
    return Boolean(await QuizParticipationModel.exists({ userId, dateKey: { $gt: dateKey } }));
  },
};

export const quizPlayerStatsStore: QuizPlayerStatsStore = {
  async get(userId) {
    const user = await UserModel.findOne({ discordId: userId }).select('stats.quiz').lean<any>();
    if (!user) return null;
    const quiz = user.stats?.quiz ?? {};
    return {
      streak: typeof quiz.streak === 'number' ? quiz.streak : null,
      bestStreak: typeof quiz.bestStreak === 'number' ? quiz.bestStreak : null,
      lastCorrectAt: quiz.lastCorrectAt ? new Date(quiz.lastCorrectAt) : null,
    };
  },
  async applyCatchUp(userId, receipt, expected: QuizPlayerStreak, update) {
    const result = await UserModel.updateOne(
      {
        discordId: userId,
        quizCatchUpReceipts: { $ne: receipt },
        'stats.quiz.streak': expected.streak,
        'stats.quiz.lastCorrectAt': expected.lastCorrectAt,
      },
      {
        $set: {
          'stats.quiz.streak': update.streak,
          'stats.quiz.bestStreak': update.bestStreak,
          ...(update.lastCorrectAt ? { 'stats.quiz.lastCorrectAt': update.lastCorrectAt } : {}),
        },
        $inc: { 'stats.quiz.totalCorrect': 1, 'stats.quiz.weeklyCorrect': update.weeklyCorrect },
        $push: { quizCatchUpReceipts: receipt },
      },
    );
    if (result.modifiedCount === 1) return 'applied';
    const user = await UserModel.findOne({ discordId: userId }).select('quizCatchUpReceipts').lean<any>();
    if (!user) return 'missing';
    return (user.quizCatchUpReceipts ?? []).includes(receipt) ? 'already' : 'conflict';
  },
};

export async function loadQuizOverrides(): Promise<QuizQuestionOverrides> {
  return new Map((await quizOverrideStore.all()).map(override => [override.questionId, override]));
}
