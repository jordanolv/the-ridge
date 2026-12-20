import type { Client, GuildTextBasedChannel } from 'discord.js';
import { UnsupportedPanelChannelError } from '../../../shared/discord/panel-messages';
import type { HubChannelMessages } from './games-hub-cleanup.service';

async function textChannel(client: Client, channelId: string): Promise<GuildTextBasedChannel> {
  const channel = await client.channels.fetch(channelId);
  if (!channel?.isTextBased() || channel.isDMBased()) throw new UnsupportedPanelChannelError(channelId);
  return channel;
}

const newestFirst = (a: { id: string }, b: { id: string }) => (BigInt(b.id) > BigInt(a.id) ? 1 : BigInt(b.id) < BigInt(a.id) ? -1 : 0);

export function discordHubMessages(client: Client): HubChannelMessages {
  return {
    async list(channelId, before) {
      const channel = await textChannel(client, channelId);
      const page = await channel.messages.fetch({ limit: 100, before, cache: false });
      return [...page.values()].map(m => ({ id: m.id, createdTimestamp: m.createdTimestamp, pinned: m.pinned })).sort(newestFirst);
    },
    async bulkDelete(channelId, ids) {
      const channel = await textChannel(client, channelId);
      await channel.bulkDelete(ids, false);
    },
    async deleteOne(channelId, id) {
      const channel = await textChannel(client, channelId);
      await channel.messages.delete(id);
    },
  };
}
