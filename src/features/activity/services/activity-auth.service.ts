import type { ActivityUser } from '../activity.types';
import { discordClientCredentials, exchangeDiscordCode, fetchDiscordIdentity } from '../../../shared/discord-oauth';

const IDENTITY_TTL_MS = 10 * 60 * 1000;

const identities = new Map<string, { user: ActivityUser; expiresAt: number }>();

export class ActivityAuthService {
  static clientId(): string {
    return discordClientCredentials().clientId;
  }

  /** Le secret client ne quitte jamais le serveur : l'Activity n'envoie que le code obtenu via `authorize`. */
  static async exchangeCode(code: string): Promise<string | null> {
    return exchangeDiscordCode(code);
  }

  /** Qui se cache derrière ce jeton ? Mis en cache pour ne pas solliciter Discord à chaque requête. */
  static async identify(accessToken: string): Promise<ActivityUser | null> {
    const cached = identities.get(accessToken);
    if (cached && cached.expiresAt > Date.now()) return cached.user;

    const user = await fetchDiscordIdentity(accessToken);
    if (!user) {
      identities.delete(accessToken);
      return null;
    }

    identities.set(accessToken, { user, expiresAt: Date.now() + IDENTITY_TTL_MS });
    return user;
  }
}
