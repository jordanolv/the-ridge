import {
  ChannelFlags,
  ChannelFlagsBitField,
  ChannelType,
  Collection,
  DiscordAPIError,
  Guild,
  PermissionFlagsBits,
  PermissionsBitField,
  RESTJSONErrorCodes,
} from 'discord.js';
import { RlPermission } from '../services/rl-channel.rules';

export const GUILD_ID = 'guild1';

export const TEXT_PERMISSIONS: RlPermission[] = ['ViewChannel', 'SendMessages', 'AttachFiles', 'EmbedLinks'];
export const THREAD_PERMISSIONS: RlPermission[] = ['ViewChannel', 'SendMessagesInThreads', 'AttachFiles', 'EmbedLinks'];

export function discordError(code: RESTJSONErrorCodes, status: number): DiscordAPIError {
  return new DiscordAPIError({ code, message: RESTJSONErrorCodes[code] }, code, status, 'DELETE', 'https://discord.test', {});
}

const THREAD_TYPES = new Set([ChannelType.PublicThread, ChannelType.PrivateThread, ChannelType.AnnouncementThread]);

export interface FakeChannelOptions {
  id: string;
  name?: string;
  type: ChannelType;
  guildId?: string;
  permissions?: RlPermission[];
  archived?: boolean;
  locked?: boolean;
  parentId?: string | null;
  unarchiveFails?: boolean;
  unarchiveError?: Error;
  messageIds?: string[];
  deleteRefusal?: RESTJSONErrorCodes;
}

export interface FakeChannel {
  id: string;
  name: string;
  type: ChannelType;
  guildId: string;
  archived: boolean;
  locked: boolean;
  parentId: string | null;
  events: string[];
  isDMBased(): boolean;
  isThread(): boolean;
  isSendable(): boolean;
  isTextBased(): boolean;
  permissionsFor(): PermissionsBitField;
  setArchived(archived: boolean): Promise<FakeChannel>;
  send(payload: unknown): Promise<{ id: string }>;
  messages: { delete(id: string): Promise<void> };
}

export function fakeChannel(options: FakeChannelOptions): FakeChannel {
  const permissions = new PermissionsBitField((options.permissions ?? []).map((name) => PermissionFlagsBits[name]));
  const messageIds = new Set(options.messageIds ?? []);
  const channel: FakeChannel = {
    id: options.id,
    name: options.name ?? options.id,
    type: options.type,
    guildId: options.guildId ?? GUILD_ID,
    archived: options.archived ?? false,
    locked: options.locked ?? false,
    parentId: options.parentId ?? null,
    events: [],
    isDMBased: () => false,
    isThread: () => THREAD_TYPES.has(options.type),
    isSendable: () => options.type !== ChannelType.GuildForum,
    isTextBased: () => options.type !== ChannelType.GuildForum,
    permissionsFor: () => permissions,
    async setArchived(archived) {
      channel.events.push(`setArchived:${archived}`);
      if (options.unarchiveError) throw options.unarchiveError;
      if (options.unarchiveFails) throw discordError(RESTJSONErrorCodes.MissingPermissions, 403);
      channel.archived = archived;
      return channel;
    },
    async send() {
      channel.events.push(channel.archived ? 'send:archived' : 'send');
      return { id: 'message1' };
    },
    messages: {
      async delete(id) {
        if (options.deleteRefusal) throw discordError(options.deleteRefusal, 403);
        if (channel.archived) throw discordError(RESTJSONErrorCodes.InvalidActionOnArchivedThread, 400);
        if (!messageIds.has(id)) throw discordError(RESTJSONErrorCodes.UnknownMessage, 404);
        messageIds.delete(id);
        channel.events.push(`delete:${id}`);
      },
    },
  };
  return channel;
}

export interface FakeForum extends FakeChannel {
  created: { name: string; message: { content: string }; appliedTags?: string[] }[];
  flags: ChannelFlagsBitField;
  availableTags: { id: string; name: string }[];
  threads: {
    fetchActive(): Promise<{ threads: Collection<string, FakeChannel> }>;
    fetchArchived(options: { type: string; limit: number }): Promise<{ threads: Collection<string, FakeChannel> }>;
    create(options: { name: string; message: { content: string }; appliedTags?: string[] }): Promise<FakeChannel>;
  };
}

export function fakeForum(options: {
  id: string;
  active?: FakeChannel[];
  archived?: FakeChannel[];
  requireTag?: boolean;
  tags?: { id: string; name: string }[];
}): FakeForum {
  const collection = (threads: FakeChannel[]) => new Collection(threads.map((thread) => [thread.id, thread]));
  const forum = {
    ...fakeChannel({ id: options.id, type: ChannelType.GuildForum, permissions: TEXT_PERMISSIONS }),
    created: [] as FakeForum['created'],
    flags: new ChannelFlagsBitField(options.requireTag ? ChannelFlags.RequireTag : 0),
    availableTags: options.tags ?? [],
  } as FakeForum;
  forum.threads = {
    fetchActive: async () => ({ threads: collection(options.active ?? []) }),
    fetchArchived: async () => ({ threads: collection(options.archived ?? []) }),
    async create(created) {
      forum.created.push(created);
      return fakeChannel({ id: `post${forum.created.length}`, name: created.name, type: ChannelType.PublicThread, parentId: forum.id });
    },
  };
  return forum;
}

export function fakeGuild(channels: FakeChannel[], options: { fetchError?: Error } = {}): Guild {
  const byId = new Map(channels.map((channel) => [channel.id, channel]));
  return {
    id: GUILD_ID,
    client: {
      channels: {
        fetch: async (id: string) => {
          if (options.fetchError) throw options.fetchError;
          const channel = byId.get(id);
          if (!channel) throw discordError(RESTJSONErrorCodes.UnknownChannel, 404);
          return channel;
        },
      },
    },
    members: { me: { id: 'bot' } },
  } as unknown as Guild;
}
