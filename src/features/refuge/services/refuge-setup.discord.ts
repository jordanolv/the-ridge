import { ChannelType, OverwriteType, type Guild, type NonThreadGuildBasedChannel, type PermissionOverwriteOptions } from 'discord.js';
import type { RefugeSetupGateway } from './refuge-setup.executor';
import type { GuildSnapshot, PlannedOverwrite, SetupChannel, SetupChannelKind } from './refuge-setup.planner';

const REASON = 'Mise en place du Refuge (npm run setup:refuge)';

function kindOf(channel: NonThreadGuildBasedChannel): SetupChannelKind {
  if (channel.type === ChannelType.GuildCategory) return 'category';
  if (channel.type === ChannelType.GuildText || channel.type === ChannelType.GuildAnnouncement) return 'text';
  return 'other';
}

function toSetupChannel(channel: NonThreadGuildBasedChannel): SetupChannel {
  return {
    id: channel.id,
    name: channel.name,
    kind: kindOf(channel),
    parentId: channel.parentId,
    overwrites: [...channel.permissionOverwrites.cache.values()].map(overwrite => ({
      id: overwrite.id,
      type: overwrite.type === OverwriteType.Role ? 'role' : 'member',
      allow: overwrite.allow.toArray(),
      deny: overwrite.deny.toArray(),
    })),
  };
}

export async function snapshotGuild(guild: Guild): Promise<GuildSnapshot> {
  const [channels, threads, me] = await Promise.all([guild.channels.fetch(), guild.channels.fetchActiveThreads(), guild.members.fetchMe()]);
  const ordered = [...channels.values()]
    .filter((channel): channel is NonThreadGuildBasedChannel => channel !== null)
    .sort((a, b) => a.rawPosition - b.rawPosition);
  return {
    id: guild.id,
    name: guild.name,
    botUserId: me.id,
    botPermissions: me.permissions.toArray(),
    channels: [
      ...ordered.map(toSetupChannel),
      ...[...threads.threads.values()].map(thread => ({ id: thread.id, name: thread.name, kind: 'thread' as const, parentId: thread.parentId, overwrites: [] })),
    ],
  };
}

const overwriteOptions = (overwrite: PlannedOverwrite): PermissionOverwriteOptions =>
  Object.fromEntries([...overwrite.allow.map(permission => [permission, true]), ...overwrite.deny.map(permission => [permission, false])]);

export function discordRefugeSetupGateway(guild: Guild): RefugeSetupGateway {
  const guildChannel = async (channelId: string) => {
    const channel = await guild.channels.fetch(channelId);
    if (!channel) throw new Error(`Salon ${channelId} introuvable.`);
    return channel;
  };

  return {
    async createCategory(name) {
      return (await guild.channels.create({ name, type: ChannelType.GuildCategory, reason: REASON })).id;
    },
    async createTextChannel(name, parentId) {
      return (await guild.channels.create({ name, type: ChannelType.GuildText, parent: parentId, reason: REASON })).id;
    },
    async renameChannel(channelId, name) {
      await (await guildChannel(channelId)).setName(name, REASON);
    },
    async editOverwrites(channelId, overwrites) {
      const channel = await guildChannel(channelId);
      if (channel.isThread()) throw new Error(`#${channel.name} est un fil : ses permissions suivent son salon parent.`);
      for (const overwrite of overwrites) {
        const type = overwrite.type === 'role' ? OverwriteType.Role : OverwriteType.Member;
        await channel.permissionOverwrites.edit(overwrite.targetId, overwriteOptions(overwrite), { type, reason: REASON });
      }
    },
  };
}
