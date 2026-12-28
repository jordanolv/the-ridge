import { PermissionFlagsBits, type Client, type Guild } from 'discord.js';
import type { RefugeCampfire, RefugeCampfireChannel, RefugeCampfireSource } from '../refuge-scene.types';

export interface VoiceChannelFacts {
  id: string;
  /** `@everyone` peut voir le salon et s'y connecter. */
  open: boolean;
  afk: boolean;
  humans: number;
}

export function publicCampfire(channels: readonly VoiceChannelFacts[]): RefugeCampfire {
  const occupied: RefugeCampfireChannel[] = channels
    .filter(channel => channel.open && !channel.afk && channel.humans > 0)
    .map(({ id, humans }) => ({ id, humans }))
    .sort((a, b) => b.humans - a.humans || a.id.localeCompare(b.id));
  return { channels: occupied };
}

const OPEN_TO_EVERYONE = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect];

export function voiceChannelFacts(guild: Guild): VoiceChannelFacts[] {
  const everyone = guild.roles.everyone;
  return [...guild.channels.cache.values()].flatMap(channel => {
    if (!channel.isVoiceBased()) return [];
    return [
      {
        id: channel.id,
        open: Boolean(channel.permissionsFor(everyone)?.has(OPEN_TO_EVERYONE)),
        afk: channel.id === guild.afkChannelId,
        humans: channel.members.filter(member => !member.user.bot).size,
      },
    ];
  });
}

export function discordCampfire(client: Client): RefugeCampfireSource {
  return guildId => {
    const guild = client.guilds.cache.get(guildId);
    return guild ? publicCampfire(voiceChannelFacts(guild)) : null;
  };
}
