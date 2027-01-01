import GameResultModel, { GameResult, ResultGame } from '../models/game-result.model';
import { isDuplicateKeyError } from '../../../../shared/utils/mongo';

export interface Champion {
  userId: string;
  wins: number;
  byGame: Partial<Record<ResultGame, number>>;
}

export class GameResultRepository {
  static async record(game: ResultGame, userId: string, rank = 1, details: GameResult['details'] = {}): Promise<void> {
    await GameResultModel.create({ game, userId, rank, details });
  }

  static async recordOnce(game: ResultGame, userId: string, ref: string, rank = 1, details: GameResult['details'] = {}): Promise<void> {
    await GameResultModel.create({ game, userId, rank, details, ref }).catch(error => {
      if (!isDuplicateKeyError(error)) throw error;
    });
  }

  /** Victoires (rang 1) par joueur sur une période, triées. */
  static async championsBetween(from: Date, to: Date, limit = 3): Promise<{ top: Champion[]; total: number }> {
    const rows = await GameResultModel.find({ rank: 1, at: { $gte: from, $lt: to } }).select('game userId').lean();
    const byUser = new Map<string, Champion>();
    for (const { userId, game } of rows) {
      const c = byUser.get(userId) ?? { userId, wins: 0, byGame: {} };
      c.wins++;
      c.byGame[game] = (c.byGame[game] ?? 0) + 1;
      byUser.set(userId, c);
    }
    const top = [...byUser.values()].sort((a, b) => b.wins - a.wins).slice(0, limit);
    return { top, total: rows.length };
  }

  static async countWins(game: ResultGame): Promise<number> {
    return GameResultModel.countDocuments({ game, rank: 1 });
  }

  static async latest(limit: number): Promise<GameResult[]> {
    return GameResultModel.find().sort({ at: -1 }).limit(limit).select('game userId rank at').lean<GameResult[]>();
  }

  static async winnersSince(from: Date): Promise<GameResult[]> {
    return GameResultModel.find({ rank: 1, at: { $gte: from } }).sort({ at: 1 }).select('game userId rank at').lean<GameResult[]>();
  }

  static async lastWinsOf(userId: string): Promise<Partial<Record<ResultGame, Date>>> {
    const rows = await GameResultModel.aggregate<{ _id: ResultGame; at: Date }>([
      { $match: { userId, rank: 1 } },
      { $group: { _id: '$game', at: { $max: '$at' } } },
    ]);
    return Object.fromEntries(rows.map((r) => [r._id, r.at]));
  }
}
