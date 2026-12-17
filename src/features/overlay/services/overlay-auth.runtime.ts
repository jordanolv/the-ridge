import { Events, RESTJSONErrorCodes } from 'discord.js';
import type { BotClient } from '../../../bot/client';
import { getGuildId } from '../../../shared/guild';
import { jwtSecret } from '../../../shared/jwt-secret';
import { LogService } from '../../../shared/logs/logs.service';
import { discordClientCredentials, exchangeDiscordCode, fetchDiscordIdentity, revokeDiscordToken } from '../../../shared/discord-oauth';
import { OverlaySessionRepository } from '../repositories/overlay-session.repository';
import { OverlayAuthService } from './overlay-auth.service';

export const OVERLAY_CALLBACK_PATH = '/api/overlay/auth/callback';

export function overlayRedirectUri(): string {
  const base = process.env.WEB_BASE_URL;
  if (!base) throw new Error('WEB_BASE_URL manquant');
  return `${base.replace(/\/+$/, '')}${OVERLAY_CALLBACK_PATH}`;
}

export function createOverlayAuthService(client: BotClient): OverlayAuthService {
  const service = new OverlayAuthService({
    sessions: OverlaySessionRepository,
    discord: {
      exchange: exchangeDiscordCode,
      identify: fetchDiscordIdentity,
      revoke: revokeDiscordToken,
      isMember: async discordId => {
        const guild = client.guilds.cache.get(getGuildId());
        if (!guild) return null;
        if (guild.members.cache.has(discordId)) return true;
        try {
          await guild.members.fetch(discordId);
          return true;
        } catch (error) {
          return (error as { code?: unknown }).code === RESTJSONErrorCodes.UnknownMember ? false : null;
        }
      },
    },
    secret: jwtSecret,
    clientId: () => discordClientCredentials().clientId,
    redirectUri: overlayRedirectUri,
    log: message => LogService.info(message, { feature: 'overlay', title: 'Overlay' }),
    now: () => new Date(),
  });
  client.on(Events.GuildMemberRemove, member => {
    service.revokeMember(member.id).catch(() => undefined);
  });
  return service;
}
