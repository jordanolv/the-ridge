import { UserMountainsRepository } from '../../peak-hunters/repositories/user-mountains.repository';
import { UserRepository, type DailyHistory, type RankedField } from '../../user/services/user.repository';
import { UserService } from '../../user/services/user.service';
import type { DatedAmount } from './stats-period';

export type { DailyHistory, RankedField };

export interface StatsAccount {
  name: string;
  totalMsg: number;
  voiceTime: number;
  dailyStreak: number;
  activityPoints: number;
  partyParticipated: number;
  messageHistory: DatedAmount[];
  voiceHistory: DatedAmount[];
  arcade: object | undefined;
}

export interface RankedRow {
  userId: string;
  name: string;
  value: number;
}

export interface StatsSource {
  account(userId: string): Promise<StatsAccount | null>;
  countUsers(): Promise<number>;
  rankBy(field: RankedField, value: number): Promise<number>;
  topBy(field: RankedField, limit: number): Promise<RankedRow[]>;
  historyTotalsSince(history: DailyHistory, since: Date): Promise<RankedRow[]>;
  collectionSizes(): Promise<{ userId: string; total: number }[]>;
  namesOf(userIds: string[]): Promise<Map<string, string>>;
}

const users = new UserRepository();

export const mongoStatsSource: StatsSource = {
  async account(userId) {
    const account = await UserService.getUserByDiscordId(userId);
    if (!account) return null;
    const stats = account.stats;
    return {
      name: account.name,
      totalMsg: stats?.totalMsg ?? 0,
      voiceTime: stats?.voiceTime ?? 0,
      dailyStreak: stats?.dailyStreak ?? 0,
      activityPoints: stats?.activityPoints ?? 0,
      partyParticipated: stats?.partyParticipated ?? 0,
      messageHistory: (stats?.messageHistory ?? []).map(m => ({ date: m.date, amount: m.count })),
      voiceHistory: (stats?.voiceHistory ?? []).map(v => ({ date: v.date, amount: v.time })),
      arcade: stats?.arcade,
    };
  },
  countUsers: () => users.countUsers(),
  rankBy: (field, value) => users.rankBy(field, value),
  async topBy(field, limit) {
    return (await users.topBy(field, limit)).map(u => ({ userId: u.discordId, name: u.name, value: u.value }));
  },
  async historyTotalsSince(history, since) {
    return (await users.historyTotalsSince(history, since)).map(u => ({ userId: u.discordId, name: u.name, value: u.value }));
  },
  collectionSizes: () => UserMountainsRepository.collectionSizes(),
  namesOf: userIds => users.namesOf(userIds),
};
