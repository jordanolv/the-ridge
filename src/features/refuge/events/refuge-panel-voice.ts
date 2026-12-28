import { Events, type Client, type VoiceState } from 'discord.js';
import { refugePanelRefresh } from '../services/refuge-panel.refresh';
import { movesCampfire } from '../services/refuge-scene.watcher';

export default {
  name: Events.VoiceStateUpdate,

  async execute(client: Client, oldState: VoiceState, newState: VoiceState) {
    const bot = Boolean((newState.member ?? oldState.member)?.user.bot);
    if (!client.isReady() || !movesCampfire({ bot, fromChannelId: oldState.channelId, toChannelId: newState.channelId })) return;
    void refugePanelRefresh(client).trigger();
  },
};
