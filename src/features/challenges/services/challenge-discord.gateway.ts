import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  ContainerBuilder,
  DiscordAPIError,
  MessageFlags,
  OverwriteType,
  PermissionFlagsBits,
  RESTJSONErrorCodes,
  SeparatorBuilder,
  TextDisplayBuilder,
  ThreadAutoArchiveDuration,
} from 'discord.js';
import { BotClient } from '../../../bot/client';
import { ChallengeDiscordGateway, MessageRemoval, MessageView } from '../challenge.types';
import { CHALLENGES_CHANNEL_NAME } from '../challenge.constants';

const plainName = (name: string) =>
  name.toLowerCase().normalize('NFD').replace(/^.*[┃|]/, '').replace(/[^a-z]/g, '');
const isChallengesName = (name: string) => plainName(name) === CHALLENGES_CHANNEL_NAME;
const DISCUSSION_CHANNEL_NAME = 'general';
const MODERATION = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ManageMessages];
const GONE_CODES = new Set<number>([RESTJSONErrorCodes.UnknownMessage, RESTJSONErrorCodes.UnknownChannel]);
const FORBIDDEN_CODES = new Set<number>([RESTJSONErrorCodes.MissingPermissions, RESTJSONErrorCodes.MissingAccess]);

function discordCode(error: unknown): number | null {
  return error instanceof DiscordAPIError ? Number(error.code) : null;
}

function toComponents(view: MessageView): ContainerBuilder[] {
  const container = new ContainerBuilder().setAccentColor(view.accent);
  view.blocks.forEach((block, index) => {
    if (index > 0) container.addSeparatorComponents(new SeparatorBuilder().setDivider(index === 1));
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(block));
  });
  if (view.buttons.length) {
    container.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(
      view.buttons.map(button => new ButtonBuilder()
        .setCustomId(button.id)
        .setLabel(button.label)
        .setStyle(button.style === 'success' ? ButtonStyle.Success : ButtonStyle.Danger)),
    ));
  }
  return [container];
}

function requireGuild() {
  const guild = BotClient.getGuild();
  if (!guild) throw new Error('Serveur Discord indisponible');
  return guild;
}

async function guildTextChannel(channelId: string) {
  const guild = requireGuild();
  const channel = await guild.client.channels.fetch(channelId).catch(() => null);
  if (!channel || channel.isDMBased() || channel.guildId !== guild.id || !channel.isTextBased()) return null;
  return channel;
}

async function sendableChannel(channelId: string) {
  const channel = await guildTextChannel(channelId);
  if (!channel || !('send' in channel)) throw new Error(`Salon ${channelId} introuvable`);
  if (channel.isThread() && channel.archived) await channel.setArchived(false).catch(() => {});
  return channel;
}

export const ChallengeDiscord: ChallengeDiscordGateway = {
  async ensureChannel(preferredId) {
    const guild = requireGuild();
    if (preferredId) {
      const preferred = await guild.channels.fetch(preferredId).catch(() => null);
      if (preferred?.type === ChannelType.GuildText) return preferred.id;
    }
    const channels = await guild.channels.fetch();
    const existing = channels.find(c => c?.type === ChannelType.GuildText && isChallengesName(c.name));
    if (existing) return existing.id;

    const created = await guild.channels.create({
      name: CHALLENGES_CHANNEL_NAME,
      type: ChannelType.GuildText,
      reason: 'Challenges : salon des défis',
      permissionOverwrites: [
        {
          id: guild.roles.everyone.id,
          type: OverwriteType.Role,
          deny: [PermissionFlagsBits.SendMessages, PermissionFlagsBits.CreatePublicThreads, PermissionFlagsBits.CreatePrivateThreads],
          allow: [PermissionFlagsBits.SendMessagesInThreads],
        },
        {
          id: guild.client.user.id,
          type: OverwriteType.Member,
          allow: [PermissionFlagsBits.SendMessages, PermissionFlagsBits.CreatePublicThreads, PermissionFlagsBits.SendMessagesInThreads],
        },
      ],
    });
    return created.id;
  },

  async postMessage(channelId, view, nonce, replyTo) {
    const channel = await sendableChannel(channelId);
    const message = await channel.send({
      components: toComponents(view),
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { parse: [] },
      nonce,
      enforceNonce: true,
      ...(replyTo ? { reply: { messageReference: replyTo, failIfNotExists: false } } : {}),
    });
    return message.id;
  },

  async editMessage(channelId, messageId, view) {
    const channel = await sendableChannel(channelId);
    await channel.messages.edit(messageId, { components: toComponents(view), allowedMentions: { parse: [] } });
  },

  async startThread(channelId, messageId, name) {
    const channel = await sendableChannel(channelId);
    const message = await channel.messages.fetch(messageId);
    if (message.thread) return message.thread.id;
    const thread = await message.startThread({ name: name.slice(0, 100), autoArchiveDuration: ThreadAutoArchiveDuration.OneWeek });
    return thread.id;
  },

  async canManageMessages(channelId) {
    try {
      const guild = requireGuild();
      const me = guild.members.me ?? await guild.members.fetchMe();
      if (!channelId) return me.permissions.has(MODERATION);
      const channel = await guildTextChannel(channelId);
      if (!channel) return null;
      return channel.permissionsFor(me)?.has(MODERATION) ?? false;
    } catch {
      return null;
    }
  },

  async deleteMessage(channelId, messageId): Promise<MessageRemoval> {
    const channel = await guildTextChannel(channelId);
    if (!channel) return 'gone';
    const me = channel.guild.members.me ?? await channel.guild.members.fetchMe();
    if (!channel.permissionsFor(me)?.has(MODERATION)) return 'forbidden';
    try {
      await channel.messages.delete(messageId);
      return 'deleted';
    } catch (error) {
      const code = discordCode(error);
      if (code !== null && GONE_CODES.has(code)) return 'gone';
      if (code !== null && FORBIDDEN_CODES.has(code)) return 'forbidden';
      throw error;
    }
  },

  async postNotice(channelId, text, ttlMs) {
    const channel = await sendableChannel(channelId);
    const notice = await channel.send({ content: text, allowedMentions: { parse: [] } });
    setTimeout(() => { notice.delete().catch(() => {}); }, ttlMs).unref();
  },

  async discussionChannelId() {
    const guild = requireGuild();
    const channel = guild.channels.cache.find(c => c.type === ChannelType.GuildText && plainName(c.name) === DISCUSSION_CHANNEL_NAME);
    return channel?.id ?? null;
  },
};
