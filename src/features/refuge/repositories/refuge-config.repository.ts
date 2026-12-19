import RefugeConfigModel from '../models/refuge-config.model';
import type { RefugeConfigStore } from '../services/refuge-config.service';

export const RefugeConfigRepository: RefugeConfigStore = {
  async find(guildId) {
    const doc = await RefugeConfigModel.findOne({ guildId }).lean();
    if (!doc) return null;
    return {
      guildId,
      settings: doc.settings,
      panel: { channelId: doc.panelMessageChannelId ?? null, messageId: doc.panelMessageId ?? null, signature: doc.panelSignature ?? null },
    };
  },

  async saveSettings(guildId, settings) {
    await RefugeConfigModel.updateOne({ guildId }, { $set: { settings } }, { upsert: true });
  },

  async savePanel(guildId, panel) {
    await RefugeConfigModel.updateOne(
      { guildId },
      { $set: { panelMessageId: panel.messageId, panelMessageChannelId: panel.channelId, panelSignature: panel.signature } },
      { upsert: true },
    );
  },

  async guildsWithPanel() {
    const docs = await RefugeConfigModel.find({ panelMessageId: { $ne: null } }, { guildId: 1 }).lean();
    return docs.map(doc => doc.guildId);
  },
};
