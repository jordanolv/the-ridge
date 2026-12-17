import type { Guild } from 'discord.js';
import type { OverlayMember } from '../overlay.types';
import type { MemberLookup } from './overlay-cards';
import type { AvatarDownload, OverlayAvatars } from './overlay-avatars';

export const AVATAR_FORMAT = { extension: 'png', size: 64, forceStatic: true } as const;
export const AVATAR_MAX_BYTES = 512 * 1024;
const DISCORD_CDN = 'https://cdn.discordapp.com/';
const DOWNLOAD_TIMEOUT_MS = 5_000;
const MEMBER_FETCH_TIMEOUT_MS = 5_000;

export const downloadDiscordAvatar: AvatarDownload = async url => {
  if (!url.startsWith(DISCORD_CDN)) return null;
  const response = await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  if (!response.ok || response.headers.get('content-type') !== 'image/png') return null;
  if (Number(response.headers.get('content-length') ?? 0) > AVATAR_MAX_BYTES) return null;
  const body = Buffer.from(await response.arrayBuffer());
  return body.length > AVATAR_MAX_BYTES ? null : body;
};

export async function guildMemberLookup(guild: Guild | undefined, avatars: OverlayAvatars, discordIds: string[]): Promise<MemberLookup> {
  const missing = [...new Set(discordIds)].filter(id => !guild?.members.cache.has(id));
  if (guild && missing.length > 0) await guild.members.fetch({ user: missing, time: MEMBER_FETCH_TIMEOUT_MS }).catch(() => null);
  return (discordId, storedName): OverlayMember => {
    const member = guild?.members.cache.get(discordId);
    if (member) return { name: member.displayName, avatar: avatars.keyFor(member.displayAvatarURL(AVATAR_FORMAT)) };
    return { name: storedName ?? 'Membre', avatar: null };
  };
}
