import { DEFAULT_GAMES_HUB_SETTINGS } from '../games-hub.types';
import GamesHubConfigModel from '../models/games-hub-config.model';
import type { GamesHubConfigStore } from '../services/games-hub-config.service';

export const GamesHubConfigRepository: GamesHubConfigStore = {
  async find(guildId) {
    const doc = await GamesHubConfigModel.findOne({ guildId }).lean();
    if (!doc) return null;
    return {
      guildId,
      settings: {
        channelId: doc.channelId ?? null,
        midnightCleanupEnabled: doc.midnightCleanupEnabled ?? true,
        dynamicNameEnabled: doc.dynamicNameEnabled ?? true,
        idleName: doc.idleName ?? DEFAULT_GAMES_HUB_SETTINGS.idleName,
        nameTemplate: doc.nameTemplate ?? DEFAULT_GAMES_HUB_SETTINGS.nameTemplate,
      },
      panel: { channelId: doc.panelMessageChannelId ?? null, messageId: doc.panelMessageId ?? null, signature: doc.panelSignature ?? null },
      names: { channelId: doc.originalNameChannelId ?? null, originalName: doc.originalChannelName ?? null },
    };
  },

  async saveSettings(guildId, settings) {
    await GamesHubConfigModel.updateOne(
      { guildId },
      {
        $set: {
          channelId: settings.channelId,
          midnightCleanupEnabled: settings.midnightCleanupEnabled,
          dynamicNameEnabled: settings.dynamicNameEnabled,
          idleName: settings.idleName,
          nameTemplate: settings.nameTemplate,
        },
      },
      { upsert: true },
    );
  },

  async savePanel(guildId, panel) {
    await GamesHubConfigModel.updateOne(
      { guildId },
      { $set: { panelMessageId: panel.messageId, panelMessageChannelId: panel.channelId, panelSignature: panel.signature } },
      { upsert: true },
    );
  },

  async saveNames(guildId, names) {
    await GamesHubConfigModel.updateOne(
      { guildId },
      { $set: { originalNameChannelId: names.channelId, originalChannelName: names.originalName } },
      { upsert: true },
    );
  },

  async guildsWithChannel() {
    const docs = await GamesHubConfigModel.find({ channelId: { $ne: null } }, { guildId: 1 }).lean();
    return docs.map(doc => doc.guildId);
  },
};
