import { DiscordAPIError, MessageFlags, RESTJSONErrorCodes, type Client, type ContainerBuilder, type MessageMentionOptions, type SendableChannels } from 'discord.js';

export interface PanelPostOptions {
  allowedMentions?: MessageMentionOptions;
}

export type PanelContent = ContainerBuilder | readonly ContainerBuilder[];

export const toComponents = (panel: PanelContent): ContainerBuilder[] => (Array.isArray(panel) ? [...panel] : [panel as ContainerBuilder]);

export interface PanelMessages {
  post(channelId: string, panel: PanelContent, options?: PanelPostOptions): Promise<string>;
  /** Faux si le message n'existe plus. */
  edit(channelId: string, messageId: string, panel: PanelContent): Promise<boolean>;
  delete(channelId: string, messageId: string): Promise<void>;
}

const GONE_CODES = new Set<number>([RESTJSONErrorCodes.UnknownMessage, RESTJSONErrorCodes.UnknownChannel]);
const isGone = (error: unknown) => error instanceof DiscordAPIError && GONE_CODES.has(Number(error.code));

const PERMISSION_CODES = new Set<number>([RESTJSONErrorCodes.MissingAccess, RESTJSONErrorCodes.MissingPermissions]);
export const isMissingPermission = (error: unknown) => error instanceof DiscordAPIError && PERMISSION_CODES.has(Number(error.code));

export class UnsupportedPanelChannelError extends Error {}

async function sendableChannel(client: Client, channelId: string): Promise<SendableChannels> {
  const channel = await client.channels.fetch(channelId);
  if (!channel?.isSendable() || channel.isDMBased()) throw new UnsupportedPanelChannelError(channelId);
  return channel;
}

export function discordPanelMessages(client: Client): PanelMessages {
  return {
    async post(channelId, panel, options) {
      const channel = await sendableChannel(client, channelId);
      const message = await channel.send({ components: toComponents(panel), flags: MessageFlags.IsComponentsV2, ...options });
      return message.id;
    },
    async edit(channelId, messageId, panel) {
      try {
        const channel = await sendableChannel(client, channelId);
        await channel.messages.edit(messageId, { components: toComponents(panel) });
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
