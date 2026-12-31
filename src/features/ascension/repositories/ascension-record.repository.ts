import { rankingKey, type AscensionCourse } from '../game/courses';
import AscensionRecordModel, { type AscensionRecord } from '../models/ascension-record.model';

const ranked = (course: AscensionCourse) => ({ courseId: rankingKey(course), bestMs: { $ne: null } });

export class AscensionRecordRepository {
  /** Compte l'arrivée et ne remplace le record que s'il est battu, en une écriture conditionnelle. */
  static async recordFinish(
    userId: string,
    course: AscensionCourse,
    displayName: string,
    characterId: string,
    timeMs: number,
    at: Date,
  ): Promise<{ bestMs: number; previousBestMs: number | null; improved: boolean }> {
    const courseId = rankingKey(course);
    const before = await AscensionRecordModel.findOneAndUpdate(
      { userId, courseId },
      { $inc: { finishedRuns: 1 }, $set: { displayName } },
      { upsert: true, new: false },
    ).lean<AscensionRecord | null>();

    const previous = before?.bestMs ?? null;
    if (previous !== null && previous <= timeMs) return { bestMs: previous, previousBestMs: previous, improved: false };

    const update = await AscensionRecordModel.updateOne(
      { userId, courseId, $or: [{ bestMs: null }, { bestMs: { $gt: timeMs } }] },
      { $set: { bestMs: timeMs, achievedAt: at, characterId } },
    );
    if (update.modifiedCount === 0) {
      const latest = await AscensionRecordModel.findOne({ userId, courseId }, { bestMs: 1 }).lean<AscensionRecord | null>();
      return { bestMs: latest?.bestMs ?? timeMs, previousBestMs: previous, improved: false };
    }
    return { bestMs: timeMs, previousBestMs: previous, improved: true };
  }

  static async top(course: AscensionCourse, limit: number): Promise<AscensionRecord[]> {
    return AscensionRecordModel.find(ranked(course)).sort({ bestMs: 1, achievedAt: 1 }).limit(limit).lean<AscensionRecord[]>();
  }

  static async find(userId: string, course: AscensionCourse): Promise<AscensionRecord | null> {
    return AscensionRecordModel.findOne({ userId, courseId: rankingKey(course) }).lean<AscensionRecord | null>();
  }

  static async countFaster(course: AscensionCourse, timeMs: number): Promise<number> {
    return AscensionRecordModel.countDocuments({ courseId: rankingKey(course), bestMs: { $lt: timeMs } });
  }

  static async countRanked(course: AscensionCourse): Promise<number> {
    return AscensionRecordModel.countDocuments(ranked(course));
  }
}
