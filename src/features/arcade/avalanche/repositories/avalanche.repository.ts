import AvalancheStateModel, { IAvalancheStateDoc } from '../models/avalanche-state.model';
import type { NumberClaim } from '../services/avalanche-registration';

export class AvalancheRepository {
  static async get(): Promise<IAvalancheStateDoc | null> {
    return AvalancheStateModel.findOne();
  }

  static async getOrCreate(): Promise<IAvalancheStateDoc> {
    const existing = await this.get();
    if (existing) return existing;
    return AvalancheStateModel.create({});
  }

  static async setLastPlanDate(date: string): Promise<void> {
    await AvalancheStateModel.updateOne({}, { $set: { lastPlanDate: date } }, { upsert: true });
  }

  static async setActive(params: {
    threadId: string;
    messageId: string;
    registrationEndsAt: Date;
    announceMessageId?: string | null;
  }): Promise<void> {
    const doc = await this.getOrCreate();
    doc.activeThreadId = params.threadId;
    doc.activeMessageId = params.messageId;
    doc.registrationEndsAt = params.registrationEndsAt;
    doc.announceMessageId = params.announceMessageId ?? undefined;
    doc.players = {};
    doc.eliminationTimes = [];
    doc.eliminatedNumbers = [];
    doc.markModified('players');
    await doc.save();
  }

  static async claimNumber(threadId: string, userId: string, num: number): Promise<NumberClaim> {
    const open = { activeThreadId: threadId, registrationEndsAt: { $gt: new Date() }, 'eliminationTimes.0': { $exists: false } };
    const numbersOfOthers = {
      $map: {
        input: { $filter: { input: { $objectToArray: { $ifNull: ['$players', {}] } }, as: 'p', cond: { $ne: ['$$p.k', userId] } } },
        as: 'p',
        in: '$$p.v',
      },
    };
    const before = await AvalancheStateModel.findOneAndUpdate(
      { ...open, $expr: { $not: [{ $in: [num, numbersOfOthers] }] } },
      { $set: { [`players.${userId}`]: num } },
      { new: false, projection: { players: 1 } },
    ).lean();
    if (before) return { status: 'claimed', previous: before.players?.[userId] ?? null };

    const stillOpen = await AvalancheStateModel.exists(open);
    return stillOpen ? { status: 'taken' } : { status: 'closed' };
  }

  static async setMessageId(messageId: string): Promise<void> {
    await AvalancheStateModel.updateOne({}, { $set: { activeMessageId: messageId } });
  }

  static async setEliminationTimes(times: Date[]): Promise<void> {
    await AvalancheStateModel.updateOne({}, { $set: { eliminationTimes: times } });
  }

  static async addEliminated(num: number): Promise<void> {
    await AvalancheStateModel.updateOne({}, { $push: { eliminatedNumbers: num } });
  }

  static async clearActive(): Promise<void> {
    await AvalancheStateModel.updateOne(
      {},
      {
        $unset: {
          activeThreadId: '',
          activeMessageId: '',
          players: '',
          registrationEndsAt: '',
          eliminationTimes: '',
          eliminatedNumbers: '',
          announceMessageId: '',
        },
      },
    );
  }
}
