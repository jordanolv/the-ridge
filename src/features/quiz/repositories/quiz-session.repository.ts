import { randomBytes } from 'crypto';
import QuizConfigModel from '../models/quiz-config.model';
import QuizSessionModel from '../models/quiz-session.model';
import type { QuizSessionRecord } from '../quiz-reports.types';
import type { QuizSessionStore } from '../services/quiz-reports.ports';
import type { QuizQuestion } from '../services/quiz.service';

const toSession = (doc: any): QuizSessionRecord => ({ sessionId: doc.sessionId, dateKey: doc.dateKey, questions: doc.questions ?? [] });

export class QuizSessionRepository {
  static async create(dateKey: string, questions: QuizQuestion[], postedAt = new Date()): Promise<string> {
    const sessionId = `${dateKey}-${randomBytes(3).toString('hex')}`;
    await QuizSessionModel.create({ sessionId, dateKey, questions, postedAt });
    return sessionId;
  }

  static async find(sessionId: string): Promise<QuizSessionRecord | null> {
    const doc = await QuizSessionModel.findOne({ sessionId }).lean();
    return doc ? toSession(doc) : null;
  }
}

export const quizSessionStore: QuizSessionStore = {
  find: sessionId => QuizSessionRepository.find(sessionId),
  async recent(limit) {
    return (await QuizSessionModel.find().sort({ postedAt: -1 }).limit(limit).lean()).map(toSession);
  },
  async activeSessionId() {
    const config = await QuizConfigModel.findOne().select('activeSessionId').lean();
    return config?.activeSessionId ?? null;
  },
};
