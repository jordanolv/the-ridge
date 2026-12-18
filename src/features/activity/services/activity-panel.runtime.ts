import { DiscordAPIError, MessageFlags, RESTJSONErrorCodes, type Client, type ContainerBuilder, type SendableChannels } from 'discord.js';
import { activityViews } from '../activity-view-catalog';
import { ActivityPanelRepository } from '../repositories/activity-panel.repository';
import { ActivityPanelService, type ActivityPanelMessages } from './activity-panel.service';
import { activityPanel } from './activity-panel.view';

const GONE_CODES = new Set<number>([RESTJSONErrorCodes.UnknownMessage, RESTJSONErrorCodes.UnknownChannel]);
const isGone = (error: unknown) => error instanceof DiscordAPIError && GONE_CODES.has(Number(error.code));

export class UnsupportedPanelChannelError extends Error {}

async function sendableChannel(client: Client, channelId: string): Promise<SendableChannels> {
  const channel = await client.channels.fetch(channelId);
  if (!channel?.isSendable() || channel.isDMBased()) throw new UnsupportedPanelChannelError(channelId);
  return channel;
}

function discordMessages(client: Client): ActivityPanelMessages {
  return {
    async post(channelId, panel: ContainerBuilder) {
      const channel = await sendableChannel(client, channelId);
      const message = await channel.send({ components: [panel], flags: MessageFlags.IsComponentsV2 });
      return message.id;
    },
    async edit(channelId, messageId, panel) {
      try {
        const channel = await sendableChannel(client, channelId);
        await channel.messages.edit(messageId, { components: [panel] });
        return true;
      } catch (error) {
        if (isGone(error)) return false;
        throw error;
      }
    },
    async delete(channelId, messageId) {
      try {
        const channel = await sendableChannel(client, channelId);
        await channel.messages.delete(messageId);
      } catch (error) {
        if (!isGone(error)) throw error;
      }
    },
  };
}

let service: ActivityPanelService | null = null;

export function activityPanels(client: Client): ActivityPanelService {
  service ??= new ActivityPanelService({
    store: ActivityPanelRepository,
    messages: discordMessages(client),
    panel: () => activityPanel(activityViews()),
  });
  return service;
}
