import { ChannelType, DiscordAPIError, DiscordjsErrorCodes, OverwriteType, RESTJSONErrorCodes, type AnyThreadChannel, type Guild, type NonThreadGuildBasedChannel, type PermissionOverwriteOptions } from 'discord.js';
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

const toSetupThread = (thread: AnyThreadChannel): SetupChannel => ({ id: thread.id, name: thread.name, kind: 'thread', parentId: thread.parentId, overwrites: [] });

const UNREACHABLE_CODES = new Set<number>([RESTJSONErrorCodes.UnknownChannel, RESTJSONErrorCodes.MissingAccess]);
const isUnreachable = (error: unknown) =>
  (error instanceof DiscordAPIError && UNREACHABLE_CODES.has(Number(error.code))) || (error as { code?: unknown })?.code === DiscordjsErrorCodes.GuildChannelUnowned;

const fetchChannelOrNull = (guild: Guild, channelId: string) =>
  guild.channels.fetch(channelId).catch(error => {
    if (isUnreachable(error)) return null;
    throw error;
  });

/** `knownChannelIds` : salons déjà configurés, relus un à un s'ils manquent (un fil archivé n'est pas listé mais reste valide). */
export async function snapshotGuild(guild: Guild, knownChannelIds: readonly string[] = []): Promise<GuildSnapshot> {
  const [channels, threads, me] = await Promise.all([guild.channels.fetch(), guild.channels.fetchActiveThreads(), guild.members.fetchMe()]);
  const listed = [
    ...[...channels.values()]
      .filter((channel): channel is NonThreadGuildBasedChannel => channel !== null)
      .sort((a, b) => a.rawPosition - b.rawPosition)
      .map(toSetupChannel),
    ...[...threads.threads.values()].map(toSetupThread),
  ];
  const listedIds = new Set(listed.map(channel => channel.id));
  const missingIds = [...new Set(knownChannelIds)].filter(id => !listedIds.has(id));
  const recovered = (await Promise.all(missingIds.map(id => fetchChannelOrNull(guild, id))))
    .filter(channel => channel !== null)
    .map(channel => (channel.isThread() ? toSetupThread(channel) : toSetupChannel(channel)));

  return {
    id: guild.id,
    name: guild.name,
    botUserId: me.id,
    botPermissions: me.permissions.toArray(),
    channels: [...listed, ...recovered],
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
