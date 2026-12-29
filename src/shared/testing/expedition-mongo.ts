import mongoose from 'mongoose';
import BotLogModel from '../logs/bot-log.model';
import UserMountainsModel from '../../features/peak-hunters/models/user-mountains.model';
import { UserMountainsRepository } from '../../features/peak-hunters/repositories/user-mountains.repository';
import TcgUserInventoryModel from '../../features/tcg/models/tcg-user-inventory.model';
import { TcgInventoryRepository } from '../../features/tcg/repositories/tcg-inventory.repository';
import type { DrawableMountain } from '../../features/expedition/services/expedition-draw';
import type { ExpeditionCollection, ExpeditionRewards } from '../../features/expedition/services/expedition.service';

type Mountain = Omit<DrawableMountain, 'owned'>;

export interface LegacyCollectionSeed {
  userId: string;
  unlockedMountains: { mountainId: string; unlockedAt: Date; rarity: string }[];
  sentierPacks?: number;
  falaisePacks?: number;
  sommetTickets?: number;
  fragments?: number;
}

const users = () => mongoose.connection.collection('users');

export function mongoExpeditionWorld(guildId: string, mountains: readonly Mountain[], fragmentsPerBooster: number) {
  const rarityOf = (id: string) => mountains.find(mountain => mountain.id === id)!.rarity;

  const collection: ExpeditionCollection = {
    async mountains(userId) {
      const doc = await UserMountainsRepository.getByUserId(userId);
      const owned = new Set((doc?.unlockedMountains ?? []).map(entry => entry.mountainId));
      return mountains.map(mountain => ({ ...mountain, owned: owned.has(mountain.id) }));
    },
    owns: (userId, mountainId) => UserMountainsRepository.isUnlocked(userId, mountainId),
    unlock: (userId, mountainId, at) => UserMountainsRepository.unlockOnce(userId, mountainId, rarityOf(mountainId), at),
  };

  const rewards: ExpeditionRewards = {
    credit: (userId, reward, receipt) => TcgInventoryRepository.creditRewardOnce(guildId, userId, reward, receipt, fragmentsPerBooster),
  };

  return {
    collection,
    rewards,
    syncIndexes: () => Promise.all([UserMountainsModel.syncIndexes(), TcgUserInventoryModel.syncIndexes()]),
    clear: () => Promise.all([UserMountainsModel.deleteMany({}), TcgUserInventoryModel.deleteMany({}), users().deleteMany({}), BotLogModel.deleteMany({})]),
    seedPlayer: (userId: string, money: number) => users().insertOne({ discordId: userId, name: userId, profil: { money, exp: 0, lvl: 1 } }),
    moneyOf: async (userId: string) => (await users().findOne({ discordId: userId }))?.profil?.money as number | undefined,
    debitReceiptsOf: async (userId: string) => ((await users().findOne({ discordId: userId }))?.debitReceipts ?? []) as string[],
    burnLogs: (userId: string) => BotLogModel.find({ kind: 'economy', flow: 'burn', userId }).lean(),
    seedCollection: (seed: LegacyCollectionSeed) => UserMountainsModel.create(seed),
    seedInventory: (userId: string, fragments: number) => TcgUserInventoryModel.create({ guildId, userId, fragments }),
    collectionOf: (userId: string) => UserMountainsModel.findOne({ userId }).lean(),
    inventoryOf: (userId: string) => TcgUserInventoryModel.findOne({ guildId, userId }).lean(),
  };
}
