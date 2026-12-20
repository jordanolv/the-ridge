import { ChannelType, type Client, type GuildTextBasedChannel } from 'discord.js';
import { GamesForumService, type GamesForumConfig, type NotifGameKey } from '../../features/discord/services/games-forum.service';
import { GamesHubConfigRepository } from '../../features/games-hub/repositories/games-hub-config.repository';
import { getGuildId } from '../guild';
import { LogService } from '../logs/logs.service';

export type GameChannelMode = 'hub' | 'forum';

export interface GameChannelTarget<C> {
  channel: C;
  mode: GameChannelMode;
}

export interface GameChannelLookup<C> {
  hubChannelId(): Promise<string | null>;
  forumThreadId(game: NotifGameKey): Promise<string | null>;
  fetch(channelId: string): Promise<C | null>;
  isHubChannel(channel: C): boolean;
  isForumThread(channel: C): boolean;
  onHubUnavailable?(channelId: string): void;
}

const FORUM_KEYS: Record<NotifGameKey, keyof GamesForumConfig> = {
  quiz: 'quizThreadId',
  bingo: 'bingoThreadId',
  justePrix: 'justePrixThreadId',
  avalanche: 'avalancheThreadId',
  enigme: 'enigmeThreadId',
};

export async function resolveHubWith<C>(lookup: GameChannelLookup<C>): Promise<GameChannelTarget<C> | null> {
  const hubId = await lookup.hubChannelId();
  if (!hubId) return null;
  const hub = await lookup.fetch(hubId);
  if (hub && lookup.isHubChannel(hub)) return { channel: hub, mode: 'hub' };
  lookup.onHubUnavailable?.(hubId);
  return null;
}

/** Salon unique des jeux s'il est réglé et joignable, sinon le post du forum comme avant. */
export async function resolveGameChannelWith<C>(lookup: GameChannelLookup<C>, game: NotifGameKey): Promise<GameChannelTarget<C> | null> {
  const hub = await resolveHubWith(lookup);
  if (hub) return hub;
  const threadId = await lookup.forumThreadId(game);
  if (!threadId) return null;
  const post = await lookup.fetch(threadId);
  return post && lookup.isForumThread(post) ? { channel: post, mode: 'forum' } : null;
}

const HUB_CHANNEL_TYPES = new Set<ChannelType>([ChannelType.GuildText, ChannelType.GuildAnnouncement]);

export async function gamesHubChannelId(guildId = getGuildId()): Promise<string | null> {
  return (await GamesHubConfigRepository.find(guildId))?.settings.channelId ?? null;
}

function discordLookup(client: Client): GameChannelLookup<GuildTextBasedChannel> {
  return {
    hubChannelId: () => gamesHubChannelId(),
    forumThreadId: async game => ((await GamesForumService.getConfig())[FORUM_KEYS[game]] as string | null) ?? null,
    fetch: async channelId => {
      const guild = await client.guilds.fetch(getGuildId()).catch(() => null);
      const channel = guild ? await guild.channels.fetch(channelId).catch(() => null) : null;
      return channel?.isTextBased() ? channel : null;
    },
    isHubChannel: channel => HUB_CHANNEL_TYPES.has(channel.type),
    isForumThread: channel => channel.isThread(),
    onHubUnavailable: channelId =>
      void LogService.warning(`Salon des jeux <#${channelId}> introuvable ou inutilisable : repli sur les posts du forum.`, {
        feature: 'games-hub',
        title: '🕹️ Salon des jeux',
      }).catch(() => {}),
  };
}

export const resolveHubChannel = (client: Client) => resolveHubWith(discordLookup(client));

export const resolveGameChannel = (client: Client, game: NotifGameKey) => resolveGameChannelWith(discordLookup(client), game);
