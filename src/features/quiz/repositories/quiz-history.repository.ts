import BotLogModel from '../../../shared/logs/bot-log.model';
import { toParisDayYMD } from '../../../shared/time/day-split';

export const QUIZ_WIN_LOG = { feature: 'Quiz', title: '🗺️ Expéditions gagnées' };

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export class QuizHistoryRepository {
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
