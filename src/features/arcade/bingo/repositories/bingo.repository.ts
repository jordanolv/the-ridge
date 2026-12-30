import BingoStateModel, { IBingoStateDoc } from '../models/bingo-state.model';

export class BingoRepository {
  static async get(): Promise<IBingoStateDoc | null> {
    return BingoStateModel.findOne();
  }

  static async getOrCreate(): Promise<IBingoStateDoc> {
    const existing = await this.get();
    if (existing) return existing;
    return BingoStateModel.create({});
  }

  static async setNextSpawn(date: Date | null): Promise<void> {
    const doc = await this.getOrCreate();
    if (date) {
      doc.nextSpawnAt = date;
    } else {
      doc.nextSpawnAt = undefined;
    }
    await doc.save();
  }

  static async setActive(params: {
    channelId: string;
    messageId: string;
    threadId: string;
    boardChannelId: string;
    originalSlowmode: number;
    target: number;
    bonusNumbers: number[];
    startedAt: Date;
    announceMessageId?: string | null;
  }): Promise<void> {
    const doc = await this.getOrCreate();
    doc.activeChannelId = params.channelId;
    doc.activeMessageId = params.messageId;
    doc.activeThreadId = params.threadId;
    doc.activeBoardChannelId = params.boardChannelId;
    doc.activeOriginalSlowmode = params.originalSlowmode;
    doc.activeTarget = params.target;
    doc.activeBonusNumbers = params.bonusNumbers;
    doc.activeStartedAt = params.startedAt;
    doc.announceMessageId = params.announceMessageId ?? undefined;
    doc.activeLastGuesserId = undefined;
    doc.activeWinnerId = undefined;
    doc.activeSettleUntil = undefined;
    doc.activeGuesses = [];
    doc.activeGuessers = [];
    doc.activeBonusFound = [];
    doc.activeCooldownUntil = new Map();
    doc.nextSpawnAt = undefined;
    await doc.save();
  }

  /** `startedAt` borne l'effacement à cette partie : une reprise tardive n'efface jamais la suivante. */
  static async clearActive(startedAt?: Date): Promise<void> {
    await BingoStateModel.updateOne(
      startedAt ? { activeStartedAt: startedAt } : {},
      {
        $unset: {
          activeChannelId: '',
          activeMessageId: '',
          activeThreadId: '',
          activeBoardChannelId: '',
          activeOriginalSlowmode: '',
          activeBonusFound: '',
          activeCooldownUntil: '',
          activeTarget: '',
          activeBonusNumbers: '',
          activeLastGuesserId: '',
          activeWinnerId: '',
          activeSettleUntil: '',
          activeGuesses: '',
          activeGuessers: '',
          activeStartedAt: '',
          announceMessageId: '',
        },
      },
    );
  }

  static async claimSettlement(startedAt: Date, now: Date, until: Date): Promise<boolean> {
    const res = await BingoStateModel.updateOne(
      {
        activeStartedAt: startedAt,
        activeWinnerId: { $exists: true },
        $or: [{ activeSettleUntil: { $exists: false } }, { activeSettleUntil: { $lte: now } }],
      },
      { $set: { activeSettleUntil: until } },
    );
    return res.modifiedCount === 1;
  }

  /** Rend le bail seulement s'il est encore le sien (`until`) : jamais celui d'une reprise qui l'a repris après échéance. */
  static async releaseSettlement(startedAt: Date, until: Date): Promise<void> {
    await BingoStateModel.updateOne({ activeStartedAt: startedAt, activeSettleUntil: until }, { $unset: { activeSettleUntil: '' } });
  }

  static async setMessageId(messageId: string): Promise<void> {
    await BingoStateModel.updateOne({ activeThreadId: { $exists: true } }, { $set: { activeMessageId: messageId } });
  }

  static async claimBonus(num: number): Promise<boolean> {
    const res = await BingoStateModel.updateOne(
      { activeBonusNumbers: num, activeWinnerId: { $exists: false } },
      { $pull: { activeBonusNumbers: num }, $push: { activeBonusFound: num } },
    );
    return res.modifiedCount === 1;
  }

  /** `null` si le coup n'est plus valide au moment de l'écriture (numéro pris, tour ou recharge entre-temps). */
  static async registerGuess(
    userId: string,
    guess: number,
    now: Date,
    cooldownUntil: Date,
    winning: boolean,
  ): Promise<{ state: IBingoStateDoc; firstOfGame: boolean } | null> {
    const cooldownPath = `activeCooldownUntil.${userId}`;
    const playable = {
      activeThreadId: { $exists: true },
      activeWinnerId: { $exists: false },
      activeGuesses: { $ne: guess },
      activeLastGuesserId: { $ne: userId },
      $or: [{ [cooldownPath]: { $exists: false } }, { [cooldownPath]: { $lte: now } }],
    };
    const update = {
      $set: { activeLastGuesserId: userId, [cooldownPath]: cooldownUntil, ...(winning ? { activeWinnerId: userId } : {}) },
      $push: { activeGuesses: guess, activeGuessers: userId },
    };
    const first = await BingoStateModel.findOneAndUpdate({ ...playable, activeGuessers: { $ne: userId } }, update, { new: true });
    if (first) return { state: first, firstOfGame: true };
    const next = await BingoStateModel.findOneAndUpdate(playable, update, { new: true });
    return next ? { state: next, firstOfGame: false } : null;
  }
}
