import RlConfigModel, { IRlConfig, RL_CONFIG_KEY } from '../models/rl-config.model';
import { DEFAULT_PODIUM_MIN_WINS, DEFAULT_PODIUM_REWARDS, DEFAULT_SHOP_POST_TIME } from '../rocket-league.constants';
import { RlConfigStore, RlSettings, ScheduleSyncStatus } from '../rocket-league.types';
import { RANK_GROUP_IDS, RankRolesStatus, RlRankConfigStore, RlRankSettings } from '../rl-ranks.types';
import { sanitizeRewards } from '../services/podium.rules';

export type RlConfigPatch = Partial<Pick<RlSettings, 'enabled' | 'channelId' | 'roleId' | 'modes' | 'teamSizes' | 'shopEnabled' | 'shopChannelId' | 'shopPostTime'>>;

export type RlRankConfigPatch = Partial<RlRankSettings>;

const SINGLETON = { key: RL_CONFIG_KEY };
const isDuplicateKey = (error: unknown) => (error as { code?: number })?.code === 11000;

function toSettings(doc: IRlConfig): RlSettings {
  return {
    enabled: doc.enabled,
    channelId: doc.channelId ?? null,
    roleId: doc.roleId ?? null,
    modes: [...(doc.modes ?? [])],
    teamSizes: [...(doc.teamSizes ?? [])],
    shopEnabled: doc.shopEnabled,
    shopChannelId: doc.shopChannelId ?? null,
    shopPostTime: doc.shopPostTime || DEFAULT_SHOP_POST_TIME,
  };
}

function toRankSettings(doc: IRlConfig): RlRankSettings {
  return {
    podiumEnabled: Boolean(doc.podiumEnabled),
    podiumChannelId: doc.podiumChannelId ?? null,
    podiumMinWins: doc.podiumMinWins ?? DEFAULT_PODIUM_MIN_WINS,
    podiumRewards: sanitizeRewards(doc.podiumRewards, DEFAULT_PODIUM_REWARDS),
    rankRolesEnabled: Boolean(doc.rankRolesEnabled),
    rankRoles: (doc.rankRoles ?? [])
      .filter((b) => RANK_GROUP_IDS.includes(b.group) && b.roleId)
      .map((b) => ({ group: b.group, roleId: b.roleId })),
  };
}

export const RlConfigRepository = {
  async getOrCreate(): Promise<IRlConfig> {
    const upsert = () => RlConfigModel.findOneAndUpdate(SINGLETON, { $setOnInsert: SINGLETON }, { upsert: true, new: true });
    return upsert().catch((error) => {
      if (isDuplicateKey(error)) return upsert();
      throw error;
    });
  },

  async get(): Promise<RlSettings> {
    return toSettings(await this.getOrCreate());
  },

  async getRankSettings(): Promise<RlRankSettings> {
    return toRankSettings(await this.getOrCreate());
  },

  async update(patch: RlConfigPatch | RlRankConfigPatch): Promise<void> {
    await this.getOrCreate();
    await RlConfigModel.updateOne(SINGLETON, { $set: patch });
  },

  async claimScheduleSlot(slot: string, nowS: number): Promise<boolean> {
    await this.getOrCreate();
    const claimed = await RlConfigModel.findOneAndUpdate(
      { ...SINGLETON, $or: [{ lastScheduleSlot: null }, { lastScheduleSlot: { $lt: slot } }] },
      { $set: { lastScheduleSlot: slot, lastScheduleFetchAt: new Date(nowS * 1000) } },
    );
    return claimed !== null;
  },

  async saveScheduleStatus(status: ScheduleSyncStatus): Promise<void> {
    await RlConfigModel.updateOne(SINGLETON, {
      $set: { lastScheduleOutcome: status.outcome, lastScheduleError: status.error, lastEstimatedAdded: status.estimatedAdded },
    });
  },

  async claimShopDay(day: string, nowS: number): Promise<boolean> {
    await this.getOrCreate();
    const claimed = await RlConfigModel.findOneAndUpdate(
      {
        ...SINGLETON,
        lastShopPostDay: { $ne: day },
        $or: [{ shopRetryAfter: null }, { shopRetryAfter: { $lte: new Date(nowS * 1000) } }],
      },
      { $set: { lastShopPostDay: day, shopRetryAfter: null } },
    );
    return claimed !== null;
  },

  async releaseShopDay(retryAfterS: number): Promise<void> {
    await RlConfigModel.updateOne(SINGLETON, { $set: { lastShopPostDay: null, shopRetryAfter: new Date(retryAfterS * 1000) } });
  },

  async announcementExpirySince(nowS: number): Promise<number> {
    await this.getOrCreate();
    await RlConfigModel.updateOne({ ...SINGLETON, announcementExpirySince: null }, { $set: { announcementExpirySince: new Date(nowS * 1000) } });
    const doc = await RlConfigModel.findOne(SINGLETON).orFail();
    return Math.floor(doc.announcementExpirySince!.getTime() / 1000);
  },
  async claimRankRolesDay(day: string): Promise<boolean> {
    await this.getOrCreate();
    const claimed = await RlConfigModel.findOneAndUpdate(
      { ...SINGLETON, $or: [{ lastRankRolesDay: null }, { lastRankRolesDay: { $lt: day } }] },
      { $set: { lastRankRolesDay: day } },
    );
    return claimed !== null;
  },

  async saveRankRolesStatus(status: RankRolesStatus): Promise<void> {
    await RlConfigModel.updateOne(SINGLETON, {
      $set: { rankRolesSyncedAt: new Date(status.at * 1000), rankRolesChanged: status.changed, rankRolesProblem: status.problem },
    });
  },
} satisfies RlConfigStore & RlRankConfigStore & Record<string, unknown>;
