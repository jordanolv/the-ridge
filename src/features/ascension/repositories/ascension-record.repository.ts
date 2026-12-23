import AscensionRecordModel, { type AscensionRecord } from '../models/ascension-record.model';

const ranked = (courseId: string) => ({ courseId, bestMs: { $ne: null } });

export class AscensionRecordRepository {
  /** Compte l'arrivée et ne remplace le record que s'il est battu, en une écriture conditionnelle. */
  static async recordFinish(userId: string, courseId: string, displayName: string, characterId: string, timeMs: number, at: Date): Promise<{ bestMs: number; improved: boolean }> {
    const before = await AscensionRecordModel.findOneAndUpdate(
      { userId, courseId },
      { $inc: { finishedRuns: 1 }, $set: { displayName } },
      { upsert: true, new: false },
    ).lean<AscensionRecord | null>();

    const previous = before?.bestMs ?? null;
    if (previous !== null && previous <= timeMs) return { bestMs: previous, improved: false };

    await AscensionRecordModel.updateOne(
      { userId, courseId, $or: [{ bestMs: null }, { bestMs: { $gt: timeMs } }] },
      { $set: { bestMs: timeMs, achievedAt: at, characterId } },
    );
    return { bestMs: timeMs, improved: true };
  }

  static async top(courseId: string, limit: number): Promise<AscensionRecord[]> {
    return AscensionRecordModel.find(ranked(courseId)).sort({ bestMs: 1, achievedAt: 1 }).limit(limit).lean<AscensionRecord[]>();
  }

  static async find(userId: string, courseId: string): Promise<AscensionRecord | null> {
    return AscensionRecordModel.findOne({ userId, courseId }).lean<AscensionRecord | null>();
  }

  static async countFaster(courseId: string, timeMs: number): Promise<number> {
    return AscensionRecordModel.countDocuments({ courseId, bestMs: { $lt: timeMs } });
  }

  static async countRanked(courseId: string): Promise<number> {
    return AscensionRecordModel.countDocuments(ranked(courseId));
  }
}
