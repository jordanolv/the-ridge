import { User as DiscordUser, Guild } from 'discord.js';
import UserModel, { IUser } from '../models/user.model';
import { ArcadeGameName } from '../../arcade/types/arcade.types';
import { isDuplicateKeyError } from '../../../shared/utils/mongo';
import { toParisDayYMD, parisMidnightUTC } from '../../../shared/time/day-split';
import { LogService } from '../../../shared/logs/logs.service';
import { MoneyFlow } from '../../../shared/logs/bot-log.model';

const HOME_SNAPSHOT_FIELDS = {
  'profil.lvl': 1,
  'profil.exp': 1,
  'profil.money': 1,
  'profil.cardTheme': 1,
  'stats.lastDailyClaimDate': 1,
  'stats.dailyStreak': 1,
  'stats.activityPoints': 1,
  'stats.lastWeekActivityPoints': 1,
  'stats.totalMsg': 1,
  'stats.voiceTime': 1,
  'stats.partyParticipated': 1,
  'stats.totalDailies': 1,
  'stats.quiz.totalAnswered': 1,
  'stats.arcade': 1,
} as const;

export class UserService {

  static async getUserByDiscordId(discordId: string) {
    return UserModel.findOne({ discordId });
  }

  /** Les historiques par jour grossissent sans fin : l'Accueil n'hydrate que ce qu'il affiche. */
  static async homeSnapshot(discordId: string) {
    return UserModel.findOne({ discordId }, HOME_SNAPSHOT_FIELDS).lean();
  }

  static async cardThemeOf(discordId: string): Promise<string | null> {
    const user = await UserModel.findOne({ discordId }, { 'profil.cardTheme': 1 }).lean();
    return user?.profil?.cardTheme ?? null;
  }

  static async getUsers() {
    return UserModel.find({});
  }

  static async createUser(userData: DiscordUser, _guildData?: Guild) {
    return UserModel.create({
      discordId: userData.id,
      name: userData.username,
      profil: { money: 50, exp: 0, lvl: 1 },
      stats: { totalMsg: 0, voiceTime: 0, voiceHistory: [] },
      infos: { registeredAt: new Date(), updatedAt: new Date() }
    });
  }

  static async updateBio(discordId: string, bio: string | null): Promise<boolean> {
    const update = bio ? { $set: { bio } } : { $unset: { bio: 1 } };
    const res = await UserModel.updateOne({ discordId }, update);
    return res.matchedCount > 0;
  }

  static async updateUser(discordId: string, updates: any) {
    return UserModel.findOneAndUpdate(
      { discordId },
      { $set: updates },
      { new: true }
    );
  }

  static async incrementTotalMsg(discordId: string) {
    return UserModel.findOneAndUpdate(
      { discordId },
      { $inc: { 'stats.totalMsg': 1 } },
      { new: true, upsert: true }
    );
  }

  static async getVoiceStatsLast14Days(discordId: string): Promise<{ date: Date; time: number }[]> {
    return this.aggregateVoiceHistoryByParisDay(discordId, 14);
  }

  static async getVoiceStatsLast7Days(discordId: string): Promise<{ date: Date; time: number }[]> {
    return this.aggregateVoiceHistoryByParisDay(discordId, 7);
  }

  private static async aggregateVoiceHistoryByParisDay(
    discordId: string,
    days: number,
  ): Promise<{ date: Date; time: number }[]> {
    const user = await UserModel.findOne({ discordId });
    if (!user) return [];

    const cutoffYMD = toParisDayYMD(new Date(Date.now() - days * 86_400_000));

    const dailyStats = new Map<string, number>();
    user.stats.voiceHistory.forEach(entry => {
      const dayYMD = toParisDayYMD(new Date(entry.date));
      if (dayYMD >= cutoffYMD) {
        dailyStats.set(dayYMD, (dailyStats.get(dayYMD) || 0) + entry.time);
      }
    });

    return Array.from(dailyStats.entries())
      .map(([dayYMD, time]) => ({ date: parisMidnightUTC(dayYMD), time }))
      .sort((a, b) => a.date.getTime() - b.date.getTime());
  }

  static async updateUserMoney(discordId: string, amount: number, reason = 'inconnu', flow: MoneyFlow = 'mint') {
    const updated = await UserModel.findOneAndUpdate(
      { discordId },
      { $inc: { 'profil.money': amount } },
      { new: true }
    );
    await LogService.economy(discordId, amount, reason, undefined, flow);
    return updated;
  }

  /** Crédit et reçu dans une seule écriture : faux si le reçu existait déjà (rien n'est versé). */
  static async creditOnce(discordId: string, amount: number, receipt: string): Promise<boolean> {
    const res = await UserModel.updateOne(
      { discordId, mintReceipts: { $ne: receipt } },
      { $inc: { 'profil.money': amount }, $push: { mintReceipts: receipt } },
    );
    if (res.matchedCount === 1) return true;
    if (!(await UserModel.exists({ discordId }))) throw new Error('compte joueur introuvable');
    return false;
  }

  static async debitOnce(discordId: string, amount: number, receipt: string): Promise<'debited' | 'already' | 'funds'> {
    const res = await UserModel.updateOne(
      { discordId, 'profil.money': { $gte: amount }, debitReceipts: { $ne: receipt } },
      { $inc: { 'profil.money': -amount }, $push: { debitReceipts: receipt } },
    );
    if (res.matchedCount === 1) return 'debited';
    if (await UserModel.exists({ discordId, debitReceipts: receipt })) return 'already';
    return 'funds';
  }

  /** Comme `debitOnce`, mais refusé si `voidReceipt` est déjà posé : débit et annulation s'excluent dans le même document. */
  static async debitUnlessVoided(discordId: string, amount: number, receipt: string, voidReceipt: string): Promise<'debited' | 'voided' | 'funds'> {
    const res = await UserModel.updateOne(
      { discordId, 'profil.money': { $gte: amount }, debitReceipts: { $nin: [receipt, voidReceipt] } },
      { $inc: { 'profil.money': -amount }, $push: { debitReceipts: receipt } },
    );
    if (res.matchedCount === 1) return 'debited';
    const receipts = (await UserModel.findOne({ discordId }, { debitReceipts: 1 }).lean())?.debitReceipts ?? [];
    if (receipts.includes(receipt)) return 'debited';
    return receipts.includes(voidReceipt) ? 'voided' : 'funds';
  }

  /** Pose `voidReceipt` si `receipt` n'est pas déjà là : un débit arrivé après ne passe plus. `paid` si le débit l'a précédé. */
  static async voidDebit(discordId: string, receipt: string, voidReceipt: string): Promise<'paid' | 'voided'> {
    await UserModel.updateOne({ discordId, debitReceipts: { $nin: [receipt, voidReceipt] } }, { $push: { debitReceipts: voidReceipt } });
    return (await UserModel.exists({ discordId, debitReceipts: receipt })) ? 'paid' : 'voided';
  }

  /** Débite seulement si le solde suffit, en une écriture : deux débits simultanés ne passent pas tous les deux. */
  static async tryDebit(discordId: string, amount: number): Promise<boolean> {
    const res = await UserModel.updateOne(
      { discordId, 'profil.money': { $gte: amount } },
      { $inc: { 'profil.money': -amount } },
    );
    return res.modifiedCount === 1;
  }

  static async buyCardThemeForever(discordId: string, themeId: string, amount: number, receipt: string): Promise<'bought' | 'owned' | 'funds'> {
    return this.buyCosmeticForever(discordId, 'profil.ownedCardThemes', themeId, amount, receipt);
  }

  static async buyAscensionSkinForever(discordId: string, skinId: string, amount: number, receipt: string) {
    return this.buyCosmeticForever(discordId, 'profil.ownedAscensionSkins', skinId, amount, receipt);
  }

  private static async buyCosmeticForever(
    discordId: string,
    field: 'profil.ownedCardThemes' | 'profil.ownedAscensionSkins',
    id: string,
    amount: number,
    receipt: string,
  ): Promise<'bought' | 'owned' | 'funds'> {
    if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error('Prix permanent invalide');
    const res = await UserModel.updateOne(
      { discordId, 'profil.money': { $gte: amount }, [field]: { $ne: id } },
      { $inc: { 'profil.money': -amount }, $addToSet: { [field]: id, debitReceipts: receipt } },
    );
    if (res.modifiedCount === 1) return 'bought';
    return (await UserModel.exists({ discordId, [field]: id })) ? 'owned' : 'funds';
  }

  static async ownedAscensionSkins(discordId: string): Promise<string[]> {
    const user = await UserModel.findOne({ discordId }, { 'profil.ownedAscensionSkins': 1 }).lean();
    return user?.profil?.ownedAscensionSkins ?? [];
  }

  static async ownedCardThemes(discordId: string): Promise<string[]> {
    const user = await UserModel.findOne({ discordId }, { 'profil.ownedCardThemes': 1 }).lean();
    return user?.profil?.ownedCardThemes ?? [];
  }

  static async hasDebitReceipt(discordId: string, receipt: string): Promise<boolean> {
    return (await UserModel.exists({ discordId, debitReceipts: receipt })) !== null;
  }

  static async getUserMoney(discordId: string): Promise<number> {
    const user = await UserModel.findOne({ discordId });
    return user?.profil?.money || 0;
  }

  static async recordArcadeWin(discordId: string, gameName: ArcadeGameName) {
    return UserModel.findOneAndUpdate(
      { discordId },
      { $inc: { [`stats.arcade.${gameName}.wins`]: 1 } },
      { new: true, upsert: true }
    );
  }

  /** Crée le compte s'il manque, comme `recordArcadeWin`, pour qu'un versement rejouable ne soit jamais refusé. */
  static async ensureAccount(discordId: string): Promise<void> {
    await UserModel.updateOne({ discordId }, { $setOnInsert: { discordId } }, { upsert: true }).catch(error => {
      if (!isDuplicateKeyError(error)) throw error;
    });
  }

  static async recordArcadeWinOnce(discordId: string, gameName: ArcadeGameName, xp: number, receipt: string): Promise<boolean> {
    await this.ensureAccount(discordId);
    const res = await UserModel.updateOne(
      { discordId, arcadeReceipts: { $ne: receipt } },
      { $inc: { [`stats.arcade.${gameName}.wins`]: 1, ...(xp > 0 ? { 'profil.exp': xp } : {}) }, $push: { arcadeReceipts: { $each: [receipt], $slice: -200 } } },
    );
    return res.modifiedCount === 1;
  }

  static async recordArcadeAttempt(discordId: string, gameName: ArcadeGameName) {
    return UserModel.findOneAndUpdate(
      { discordId },
      { $inc: { [`stats.arcade.${gameName}.attempts`]: 1 } },
      { new: true, upsert: true }
    );
  }

  static async recordArcadeLoss(discordId: string, gameName: ArcadeGameName) {
    return UserModel.findOneAndUpdate(
      { discordId },
      { $inc: { [`stats.arcade.${gameName}.losses`]: 1 } },
      { new: true, upsert: true }
    );
  }

  static async getArcadeStats(discordId: string, gameName?: ArcadeGameName) {
    const user = await UserModel.findOne({ discordId });
    if (!user?.stats?.arcade) return gameName ? { wins: 0, losses: 0 } : { shifumi: { wins: 0, losses: 0 }, puissance4: { wins: 0, losses: 0 }, morpion: { wins: 0, losses: 0 }, battle: { wins: 0, losses: 0 } };

    if (gameName) {
      return user.stats.arcade[gameName] || { wins: 0, losses: 0 };
    }

    return user.stats.arcade;
  }

  static async updateDailyStreak(discordId: string): Promise<IUser | null> {
    const user = await UserModel.findOne({ discordId });
    if (!user) return null;

    const now = new Date();
    const toParisDay = (d: Date) => d.toLocaleDateString('sv', { timeZone: 'Europe/Paris' });
    const today = toParisDay(now);

    if (!user.stats.lastActivityDate) {
      return UserModel.findOneAndUpdate(
        { discordId },
        {
          $set: {
            'stats.lastActivityDate': now,
            'stats.dailyStreak': 1
          }
        },
        { new: true }
      );
    }

    const lastActivity = new Date(user.stats.lastActivityDate);
    const lastActivityDay = toParisDay(lastActivity);

    const diffDays = Math.floor((Date.parse(today) - Date.parse(lastActivityDay)) / (1000 * 60 * 60 * 24));

    if (diffDays === 0) {
      return user;
    } else if (diffDays === 1) {
      return UserModel.findOneAndUpdate(
        { discordId },
        {
          $set: { 'stats.lastActivityDate': now },
          $inc: { 'stats.dailyStreak': 1 }
        },
        { new: true }
      );
    } else {
      return UserModel.findOneAndUpdate(
        { discordId },
        {
          $set: {
            'stats.lastActivityDate': now,
            'stats.dailyStreak': 1
          }
        },
        { new: true }
      );
    }
  }

}
