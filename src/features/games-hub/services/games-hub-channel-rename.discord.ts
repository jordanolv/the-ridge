import { RateLimitError, REST, Routes, type Client } from 'discord.js';
import { ChannelRenameRateLimited } from '../../../shared/discord/channel-rename-queue';

const RENAME_LIMIT_WINDOW_MS = 10 * 60_000;
const REASON = 'Salon des jeux : jeu du moment';

export function discordChannelRenamer(client: Client): (channelId: string, name: string) => Promise<void> {
  // Le REST du client attend en silence la fin d'une limite de renommage (jusqu'à 10 min) : celui-ci rejette tout de suite.
  let rest: REST | null = null;
  return async (channelId, name) => {
    rest ??= new REST({ version: '10', rejectOnRateLimit: () => true }).setToken(client.token ?? '');
    try {
      await rest.patch(Routes.channel(channelId), { body: { name }, reason: REASON });
    } catch (error) {
      if (!(error instanceof RateLimitError)) throw error;
      const waitMs = Math.max(error.retryAfter, error.sublimitTimeout, error.timeToReset);
      throw new ChannelRenameRateLimited(waitMs > 0 ? waitMs : RENAME_LIMIT_WINDOW_MS);
    }
  };
}
