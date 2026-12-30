import { ChannelType, DiscordAPIError, MessageFlags, PermissionFlagsBits, PermissionsBitField, RESTJSONErrorCodes, type Client, type Guild, type PermissionOverwriteOptions, type TextChannel } from 'discord.js';
import { botCanAttachFiles } from '../../../shared/discord/attach-files';
import { discordFiles, referencedBannerFiles, withoutBanners } from '../../../shared/discord/banners';
import { isMissingPermission } from '../../../shared/discord/panel-messages';
import { ArenaChannelGoneError, ArenaChannelPermissionError, type ArenaChannelAccess, type ArenaChannelGateway } from '../arena.ports';
import type { ArenaMessage } from './arena-channel.views';

const REASON = 'Arène : salon du tournoi';
const GONE_CODES = new Set<number>([RESTJSONErrorCodes.UnknownChannel]);
const isUnknownChannel = (error: unknown) => error instanceof DiscordAPIError && GONE_CODES.has(Number(error.code));
const isUnknownMessage = (error: unknown) => error instanceof DiscordAPIError && Number(error.code) === RESTJSONErrorCodes.UnknownMessage;

export const MEMBERS_CAN = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory];
export const MEMBERS_CANNOT = [
  PermissionFlagsBits.SendMessages,
  PermissionFlagsBits.SendMessagesInThreads,
  PermissionFlagsBits.CreatePublicThreads,
  PermissionFlagsBits.CreatePrivateThreads,
  PermissionFlagsBits.AddReactions,
  PermissionFlagsBits.UseApplicationCommands,
  PermissionFlagsBits.UseExternalApps,
];
export const DISCUSSION_MEMBERS_CAN = [
  PermissionFlagsBits.ViewChannel,
  PermissionFlagsBits.ReadMessageHistory,
  PermissionFlagsBits.SendMessages,
  PermissionFlagsBits.SendMessagesInThreads,
  PermissionFlagsBits.AddReactions,
];
export const BOT_CAN = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks, PermissionFlagsBits.AttachFiles, PermissionFlagsBits.ReadMessageHistory];

const namesOf = (flags: readonly bigint[]) => new PermissionsBitField([...flags]).toArray();
export const lockedForMembers = (): PermissionOverwriteOptions => ({
  ...Object.fromEntries(namesOf(MEMBERS_CAN).map(name => [name, true])),
  ...Object.fromEntries(namesOf(MEMBERS_CANNOT).map(name => [name, false])),
});

/** Les bannières citées sont renvoyées à chaque édition (Discord remplace alors la pièce jointe) ; sans *Joindre des fichiers*, le message part sans elles. */
export function arenaMessagePayload(message: ArenaMessage, canAttachFiles: boolean) {
  const files = referencedBannerFiles(message);
  if (files.length === 0) return { components: message };
  return canAttachFiles ? { components: message, files: discordFiles(files) } : { components: withoutBanners(message) };
}

export interface ArenaDiscordChannelOptions {
  guildId: string;
  gamesChannelId: () => Promise<string | null>;
}

export function discordArenaChannels(client: Client, options: ArenaDiscordChannelOptions): ArenaChannelGateway<ArenaMessage> {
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
    if (!channel) throw new ArenaChannelGoneError(channelId);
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

    async channelsIn(categoryId) {
      const channels = await (await guild()).channels.fetch();
      return [...channels.values()].filter(channel => channel?.parentId === categoryId).map(channel => channel!.id);
    },

    async findChannel(name, categoryId) {
      const channels = await (await guild()).channels.fetch();
      const inScope = (parentId: string | null) => categoryId === undefined || parentId === categoryId;
      return [...channels.values()].find(channel => channel?.type === ChannelType.GuildText && channel.name === name && inScope(channel.parentId))?.id ?? null;
    },

    async findCategory(name) {
      const channels = await (await guild()).channels.fetch();
      return [...channels.values()].find(channel => channel?.type === ChannelType.GuildCategory && channel.name === name)?.id ?? null;
    },

    async createCategory(name, anchorId) {
      const target = await guild();
      const me = await target.members.fetchMe();
      if (!me.permissions.has(PermissionFlagsBits.ManageChannels)) throw new ArenaChannelPermissionError('il manque au bot la permission Gérer les salons');
      const anchor = anchorId ? await target.channels.fetch(anchorId).catch(() => null) : null;
      try {
        const created = await target.channels.create({
          name,
          type: ChannelType.GuildCategory,
          ...(anchor?.type === ChannelType.GuildCategory ? { position: anchor.position + 1 } : {}),
          reason: REASON,
        });
        return created.id;
      } catch (error) {
        if (isMissingPermission(error)) throw new ArenaChannelPermissionError('Discord refuse la création de la catégorie (permissions du bot)');
        throw error;
      }
    },

    async findMessageWithButton(channelId, customId) {
      const channel = await textChannel(channelId);
      const recent = await channel.messages.fetch({ limit: 100 });
      const marker = `"custom_id":${JSON.stringify(customId)}`;
      const found = [...recent.values()].find(message => message.author.id === client.user?.id && JSON.stringify(message.components.map(component => component.toJSON())).includes(marker));
      return found ? { messageId: found.id, postedAt: found.createdAt } : null;
    },

    async createChannel(name, categoryId, access: ArenaChannelAccess = 'readonly') {
      const target = await guild();
      const me = await target.members.fetchMe();
      const parent = categoryId ? await target.channels.fetch(categoryId).catch(() => null) : null;
      if (categoryId && !parent) throw new Error('catégorie introuvable');
      const scope = parent ? parent.permissionsFor(me) : me.permissions;
      if (!scope?.has(PermissionFlagsBits.ManageChannels)) throw new ArenaChannelPermissionError('il manque au bot la permission Gérer les salons');
      try {
        const channel = await target.channels.create({
          name,
          type: ChannelType.GuildText,
          parent: parent?.id,
          permissionOverwrites: [
            access === 'discussion' ? { id: target.roles.everyone, allow: DISCUSSION_MEMBERS_CAN } : { id: target.roles.everyone, allow: MEMBERS_CAN, deny: MEMBERS_CANNOT },
            { id: me, allow: BOT_CAN },
          ],
          reason: REASON,
        });
        return channel.id;
      } catch (error) {
        if (isMissingPermission(error)) throw new ArenaChannelPermissionError('Discord refuse la création du salon (permissions du bot)');
        throw error;
      }
    },

    async post(channelId, message) {
      const channel = await textChannel(channelId);
      try {
        const sent = await channel.send({ ...arenaMessagePayload(message, botCanAttachFiles(channel)), flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } });
        return sent.id;
      } catch (error) {
        if (isUnknownChannel(error)) throw new ArenaChannelGoneError(channelId);
        throw error;
      }
    },

    async edit(channelId, messageId, message) {
      const channel = await textChannel(channelId);
      try {
        await channel.messages.edit(messageId, { ...arenaMessagePayload(message, botCanAttachFiles(channel)), allowedMentions: { parse: [] } });
        return true;
      } catch (error) {
        if (isUnknownMessage(error)) return false;
        if (isUnknownChannel(error)) throw new ArenaChannelGoneError(channelId);
        throw error;
      }
    },

    async lock(channelId) {
      const channel = await textChannel(channelId);
      await channel.permissionOverwrites.edit(channel.guild.roles.everyone, lockedForMembers(), { reason: REASON });
    },

    async move(channelId, categoryId) {
      const channel = await textChannel(channelId);
      const archiveCategory = await category(channel.guild, categoryId);
      if (!archiveCategory) throw new Error('catégorie d’archive introuvable');
      if (channel.parentId !== archiveCategory) await channel.setParent(archiveCategory, { lockPermissions: false, reason: REASON });
    },

    async delete(channelId) {
      try {
        const channel = await (await guild()).channels.fetch(channelId);
        await channel?.delete(REASON);
      } catch (error) {
        if (isUnknownChannel(error)) return;
        throw error;
      }
    },
  };
}
