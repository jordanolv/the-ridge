import { ChannelType, type Guild } from 'discord.js';
import type { BotClient } from '../../bot/client';
import type { CreatableChannelType, GuildMeta, NamedOption } from './admin-sections.types';

const CHANNEL_NAME_MAX = 90;

const byName = (a: NamedOption, b: NamedOption) => a.name.localeCompare(b.name);

function channelsOf(guild: Guild, types: ChannelType[]): NamedOption[] {
  return guild.channels.cache
    .filter(channel => types.includes(channel.type))
    .map(channel => ({ id: channel.id, name: channel.name }))
    .sort(byName);
}

export function loadGuildMeta(client: BotClient): GuildMeta | null {
  const guild = client.guilds.cache.get(process.env.GUILD_ID ?? '');
  if (!guild) return null;
  return {
    channels: channelsOf(guild, [ChannelType.GuildText, ChannelType.GuildAnnouncement]),
    forums: channelsOf(guild, [ChannelType.GuildForum]),
    voiceChannels: channelsOf(guild, [ChannelType.GuildVoice]),
    categories: channelsOf(guild, [ChannelType.GuildCategory]),
    roles: guild.roles.cache
      .filter(role => role.id !== guild.id && !role.managed)
      .map(role => ({ id: role.id, name: role.name }))
      .sort(byName),
  };
}

export type ChannelCreation = { ok: true; channel: NamedOption } | { ok: false; status: number; error: string };

export async function createGuildChannel(client: BotClient, body: { name?: unknown; type?: unknown }): Promise<ChannelCreation> {
  const name = String(body.name ?? '').trim().slice(0, CHANNEL_NAME_MAX);
  if (!name) return { ok: false, status: 400, error: 'Nom de channel requis' };
  const guild = client.guilds.cache.get(process.env.GUILD_ID ?? '');
  if (!guild) return { ok: false, status: 503, error: 'Guild introuvable' };
  const type: CreatableChannelType = body.type === 'forum' ? 'forum' : 'text';
  try {
    const channel = await guild.channels.create({ name, type: type === 'forum' ? ChannelType.GuildForum : ChannelType.GuildText });
    return { ok: true, channel: { id: channel.id, name: channel.name } };
  } catch (error) {
    return { ok: false, status: 500, error: error instanceof Error ? error.message : 'Création impossible' };
  }
}
