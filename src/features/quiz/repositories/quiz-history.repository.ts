import BotLogModel from '../../../shared/logs/bot-log.model';
import { toParisDayYMD } from '../../../shared/time/day-split';
import UserModel from '../../user/models/user.model';

export interface QuizStatsSnapshot {
  streak: number;
  lastCorrectAt: Date | null;
}

export const QUIZ_WIN_LOG = { feature: 'Quiz', title: '🗺️ Expéditions gagnées' };

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export class QuizHistoryRepository {
  static async stats(userId: string): Promise<QuizStatsSnapshot | null> {
    const user = await UserModel.findOne({ discordId: userId }).select('stats.quiz').lean<any>();
    if (!user) return null;
    const quiz = user.stats?.quiz ?? {};
    return { streak: quiz.streak ?? 0, lastCorrectAt: quiz.lastCorrectAt ? new Date(quiz.lastCorrectAt) : null };
  }

  /** Jours (Paris) où le joueur a gagné au quiz, d'après le journal des gains (rétention 90 jours). */
  static async winDays(userId: string, since: Date): Promise<Set<string>> {
    const logs = await BotLogModel.find({
      ...QUIZ_WIN_LOG,
      message: { $regex: `^<@${escapeRegex(userId)}> a remporté` },
      createdAt: { $gte: since },
    })
      .select('createdAt')
      .lean();
    return new Set(logs.map(log => toParisDayYMD(new Date(log.createdAt))));
  }
}
