import {
  AnyThreadChannel,
  Channel,
  ChannelFlags,
  ChannelType,
  DiscordAPIError,
  ForumChannel,
  Guild,
  GuildBasedChannel,
  GuildMember,
  MediaChannel,
  PermissionFlagsBits,
  RESTJSONErrorCodes,
  SendableChannels,
} from 'discord.js';
import { MessageDeletion, RlSettings } from '../rocket-league.types';
import { RlChannelFacts, RlChannelKind, RlChannelUse, postingProblem } from './rl-channel.rules';

export const DEFAULT_FORUM_POST_TITLE = '🚀 Rocket League';
export const FORUM_POST_OPENING = 'Ici, le bot annonce les tournois Rocket League du jour et publie la boutique du jeu.';
const ARCHIVED_POSTS_LISTED = 20;
const THREAD_NAME_MAX = 100;

type RlChannelSettings = Pick<RlSettings, 'channelId' | 'shopChannelId'>;

const CHANNEL_FIELDS: { key: keyof RlChannelSettings; use: RlChannelUse; label: string }[] = [
  { key: 'channelId', use: 'reminders', label: 'Salon des annonces' },
  { key: 'shopChannelId', use: 'shop', label: 'Salon de la boutique' },
];

export interface RlChannelReport {
  id: string;
  name: string | null;
  kind: RlChannelKind | 'missing';
  parentId: string | null;
  archived: boolean;
  problem: string | null;
}

export interface RlForumPost {
  id: string;
  name: string;
  archived: boolean;
}

interface Located {
  channel: GuildBasedChannel;
  me: GuildMember;
}

function channelKind(channel: GuildBasedChannel): RlChannelKind {
  if (channel.isThread()) return 'thread';
  if (channel.type === ChannelType.GuildText || channel.type === ChannelType.GuildAnnouncement) return 'text';
  if (channel.type === ChannelType.GuildForum || channel.type === ChannelType.GuildMedia) return 'forum';
  return 'other';
}

function channelFacts(channel: GuildBasedChannel, me: GuildMember): RlChannelFacts {
  const permissions = channel.permissionsFor(me);
  return {
    kind: channelKind(channel),
    name: channel.name,
    locked: channel.isThread() && Boolean(channel.locked),
    granted: (permission) => permissions?.has(PermissionFlagsBits[permission]) ?? false,
  };
}

type ReopenFailure = (threadName: string, error: unknown) => void;

export async function reopenArchivedThread(channel: Channel | null, onFailure: ReopenFailure = () => {}): Promise<void> {
  if (!channel?.isThread() || !channel.archived) return;
  await channel.setArchived(false, 'Publication Rocket League').catch((error) => onFailure(channel.name, error));
}

const GONE = new Set<number>([RESTJSONErrorCodes.UnknownChannel, RESTJSONErrorCodes.UnknownMessage]);
const REFUSED = new Set<number>([RESTJSONErrorCodes.MissingAccess, RESTJSONErrorCodes.MissingPermissions]);

function knownDeletionOutcome(error: unknown): MessageDeletion | null {
  if (!(error instanceof DiscordAPIError)) return null;
  const code = Number(error.code);
  if (GONE.has(code)) return 'missing';
  return REFUSED.has(code) ? 'forbidden' : null;
}

const toPost = (thread: AnyThreadChannel): RlForumPost => ({ id: thread.id, name: thread.name, archived: Boolean(thread.archived) });

export class RlChannelDirectory {
  constructor(
    private readonly guild: () => Guild | undefined,
    private readonly onReopenFailed: ReopenFailure = () => {},
  ) {}

  async inspect(channelId: string, use: RlChannelUse): Promise<RlChannelReport> {
    const located = await this.locate(channelId);
    if (!located) {
      return { id: channelId, name: null, kind: 'missing', parentId: null, archived: false, problem: `Salon ${channelId} introuvable sur le serveur.` };
    }
    const { channel, me } = located;
    return {
      id: channelId,
      name: channel.name,
      kind: channelKind(channel),
      parentId: channel.isThread() ? channel.parentId : null,
      archived: channel.isThread() && Boolean(channel.archived),
      problem: postingProblem(channelFacts(channel, me), use),
    };
  }

  async problemWith(channelId: string, use: RlChannelUse): Promise<string | null> {
    try {
      return (await this.inspect(channelId, use)).problem;
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  }

  async openForPosting(channelId: string, use: RlChannelUse): Promise<SendableChannels> {
    const located = await this.locate(channelId);
    if (!located) throw new Error(`Salon ${channelId} introuvable`);
    const { channel, me } = located;
    const problem = postingProblem(channelFacts(channel, me), use);
    if (problem) throw new Error(problem);
    await reopenArchivedThread(channel, this.onReopenFailed);
    if (!channel.isSendable()) throw new Error(`#${channel.name} n'accepte pas de messages`);
    return channel;
  }

  async deleteMessage(channelId: string, messageId: string): Promise<MessageDeletion> {
    const guild = this.requireGuild();
    try {
      const channel = await guild.client.channels.fetch(channelId);
      if (!channel || channel.isDMBased() || channel.guildId !== guild.id || !channel.isTextBased()) return 'missing';
      if (channel.isThread() && channel.archived) await channel.setArchived(false, 'Retrait d\'une annonce Rocket League');
      await channel.messages.delete(messageId);
      return 'deleted';
    } catch (error) {
      const outcome = knownDeletionOutcome(error);
      if (outcome) return outcome;
      throw error;
    }
  }

  async listForumPosts(forumId: string): Promise<RlForumPost[]> {
    const forum = await this.forum(forumId);
    const [active, archived] = await Promise.all([
      forum.threads.fetchActive(),
      forum.threads.fetchArchived({ type: 'public', limit: ARCHIVED_POSTS_LISTED }),
    ]);
    const threads = new Map([...active.threads, ...archived.threads]);
    return [...threads.values()].map(toPost);
  }

  async createForumPost(forumId: string, title: string): Promise<RlForumPost> {
    const forum = await this.forum(forumId);
    const requiredTag = forum.flags.has(ChannelFlags.RequireTag) ? forum.availableTags[0]?.id : undefined;
    const thread = await forum.threads.create({
      name: (title.trim() || DEFAULT_FORUM_POST_TITLE).slice(0, THREAD_NAME_MAX),
      message: { content: FORUM_POST_OPENING, allowedMentions: { parse: [] } },
      ...(requiredTag ? { appliedTags: [requiredTag] } : {}),
    });
    return toPost(thread);
  }

  private async forum(forumId: string): Promise<ForumChannel | MediaChannel> {
    const located = await this.locate(forumId);
    if (!located || channelKind(located.channel) !== 'forum') throw new Error(`Forum ${forumId} introuvable sur le serveur`);
    return located.channel as ForumChannel | MediaChannel;
  }

  private requireGuild(): Guild {
    const guild = this.guild();
    if (!guild) throw new Error('Serveur Discord indisponible');
    return guild;
  }

  private async locate(channelId: string): Promise<Located | null> {
    const guild = this.requireGuild();
    const channel = await guild.client.channels.fetch(channelId).catch(() => null);
    if (!channel || channel.isDMBased() || channel.guildId !== guild.id) return null;
    return { channel, me: guild.members.me ?? await guild.members.fetchMe() };
  }
}

export async function channelChoiceProblem(
  directory: Pick<RlChannelDirectory, 'problemWith'>,
  choice: Partial<Record<keyof RlChannelSettings, string | null>>,
  current: RlChannelSettings,
): Promise<string | null> {
  for (const { key, use, label } of CHANNEL_FIELDS) {
    const next = choice[key];
    if (!next || next === current[key]) continue;
    const problem = await directory.problemWith(next, use);
    if (problem) return `${label} : ${problem}`;
  }
  return null;
}
