import RlConfigModel, { IRlConfig } from '../models/rl-config.model';
import { RlConfigStore, RlSettings, ScheduleSyncStatus } from '../rocket-league.types';

export type RlConfigPatch = Partial<Pick<RlSettings, 'enabled' | 'channelId' | 'roleId' | 'modes' | 'teamSizes' | 'shopEnabled' | 'shopChannelId'>>;

function toSettings(doc: IRlConfig): RlSettings {
  return {
    enabled: doc.enabled,
    channelId: doc.channelId ?? null,
    roleId: doc.roleId ?? null,
    modes: [...(doc.modes ?? [])],
    teamSizes: [...(doc.teamSizes ?? [])],
    shopEnabled: doc.shopEnabled,
    shopChannelId: doc.shopChannelId ?? null,
    lastShopSignature: doc.lastShopSignature ?? null,
  };
}

export const RlConfigRepository = {
  async getOrCreate(): Promise<IRlConfig> {
    return (await RlConfigModel.findOne()) ?? RlConfigModel.create({});
  },

  async get(): Promise<RlSettings> {
    return toSettings(await this.getOrCreate());
  },

  async update(patch: RlConfigPatch): Promise<void> {
    await this.getOrCreate();
    await RlConfigModel.updateOne({}, { $set: patch });
  },

  async claimScheduleFetch(nowS: number, intervalS: number): Promise<boolean> {
    await this.getOrCreate();
    const dueBefore = new Date((nowS - intervalS) * 1000);
    const claimed = await RlConfigModel.findOneAndUpdate(
      { $or: [{ lastScheduleFetchAt: null }, { lastScheduleFetchAt: { $lte: dueBefore } }] },
      { $set: { lastScheduleFetchAt: new Date(nowS * 1000) } },
    );
    return claimed !== null;
  },

  async saveScheduleStatus(status: ScheduleSyncStatus): Promise<void> {
    await RlConfigModel.updateOne({}, {
      $set: { lastScheduleOutcome: status.outcome, lastScheduleError: status.error, lastEstimatedAdded: status.estimatedAdded },
    });
  },

  async saveShopSignature(signature: string): Promise<void> {
    await RlConfigModel.updateOne({}, { $set: { lastShopSignature: signature } });
  },
} satisfies RlConfigStore & Record<string, unknown>;
