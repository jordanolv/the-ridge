import { ChannelType, DiscordAPIError, MessageFlags, PermissionFlagsBits, RESTJSONErrorCodes, type Client, type Guild, type TextChannel } from 'discord.js';
import { isMissingPermission } from '../../../shared/discord/panel-messages';
import { KickoffChannelGoneError, KickoffChannelPermissionError, type KickoffChannelGateway } from '../kickoff.ports';
import type { KickoffMessage } from './kickoff-channel.views';

const REASON = 'Kickoff 1v1 : salon du tournoi';
const GONE_CODES = new Set<number>([RESTJSONErrorCodes.UnknownChannel]);
const isUnknownChannel = (error: unknown) => error instanceof DiscordAPIError && GONE_CODES.has(Number(error.code));
const isUnknownMessage = (error: unknown) => error instanceof DiscordAPIError && Number(error.code) === RESTJSONErrorCodes.UnknownMessage;

const READ_ONLY_FOR_MEMBERS = {
  allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory],
  deny: [PermissionFlagsBits.SendMessages, PermissionFlagsBits.SendMessagesInThreads, PermissionFlagsBits.CreatePublicThreads, PermissionFlagsBits.CreatePrivateThreads],
};
const BOT_WRITES = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks, PermissionFlagsBits.ReadMessageHistory];

export interface KickoffDiscordChannelOptions {
  guildId: string;
  gamesChannelId: () => Promise<string | null>;
}

export function discordKickoffChannels(client: Client, options: KickoffDiscordChannelOptions): KickoffChannelGateway<KickoffMessage> {
  const guild = () => client.guilds.fetch(options.guildId);

  async function category(target: Guild, id: string | null): Promise<string | null> {
    if (!id) return null;
    const channel = await target.channels.fetch(id).catch(() => null);
    return channel?.type === ChannelType.GuildCategory ? channel.id : null;
  }

  async function textChannel(channelId: string): Promise<TextChannel> {
    const channel = await (await guild()).channels.fetch(channelId).catch(error => {
      if (isUnknownChannel(error)) return null;
      throw error;
    });
    if (!channel) throw new KickoffChannelGoneError(channelId);
    if (channel.type !== ChannelType.GuildText && channel.type !== ChannelType.GuildAnnouncement) throw new Error(`le salon ${channelId} n’accepte pas de messages`);
    return channel as TextChannel;
  }

  return {
    async resolveCategory(preferredId) {
      const target = await guild();
      const preferred = await category(target, preferredId);
      if (preferred) return preferred;
      const hubId = await options.gamesChannelId();
      const hub = hubId ? await target.channels.fetch(hubId).catch(() => null) : null;
      return category(target, hub?.parentId ?? null);
    },

    async createChannel(name, categoryId) {
      const target = await guild();
      const me = await target.members.fetchMe();
      const parent = categoryId ? await target.channels.fetch(categoryId).catch(() => null) : null;
      const scope = parent ? parent.permissionsFor(me) : me.permissions;
      if (!scope?.has(PermissionFlagsBits.ManageChannels)) throw new KickoffChannelPermissionError('il manque au bot la permission Gérer les salons');
      try {
        const channel = await target.channels.create({
          name,
          type: ChannelType.GuildText,
          parent: parent?.id,
          permissionOverwrites: [
            { id: target.roles.everyone, ...READ_ONLY_FOR_MEMBERS },
            { id: me, allow: BOT_WRITES },
          ],
          reason: REASON,
        });
        return channel.id;
      } catch (error) {
        if (isMissingPermission(error)) throw new KickoffChannelPermissionError('Discord refuse la création du salon (permissions du bot)');
        throw error;
      }
    },

    async post(channelId, message) {
      const channel = await textChannel(channelId);
      try {
        const sent = await channel.send({ components: message, flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } });
        return sent.id;
      } catch (error) {
        if (isUnknownChannel(error)) throw new KickoffChannelGoneError(channelId);
        throw error;
      }
    },

    async edit(channelId, messageId, message) {
      const channel = await textChannel(channelId);
      try {
        await channel.messages.edit(messageId, { components: message, allowedMentions: { parse: [] } });
        return true;
      } catch (error) {
        if (isUnknownMessage(error)) return false;
        if (isUnknownChannel(error)) throw new KickoffChannelGoneError(channelId);
        throw error;
      }
    },

    async archive(channelId, categoryId) {
      const channel = await textChannel(channelId);
      const archiveCategory = await category(channel.guild, categoryId);
      if (archiveCategory && channel.parentId !== archiveCategory) await channel.setParent(archiveCategory, { lockPermissions: false, reason: REASON });
      // Le salon est en lecture seule depuis sa création ; couper aussi les réactions demande Gérer les permissions, que le bot n'a pas toujours.
      await channel.permissionOverwrites.edit(channel.guild.roles.everyone, { AddReactions: false }, { reason: REASON }).catch(error => {
        if (!isMissingPermission(error)) throw error;
      });
    },

    async delete(channelId) {
      try {
        const channel = await textChannel(channelId);
        await channel.delete(REASON);
      } catch (error) {
        if (error instanceof KickoffChannelGoneError || isUnknownChannel(error)) return;
        throw error;
      }
    },
  };
}
