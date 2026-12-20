import { ChannelType, type Guild } from 'discord.js';
import { Router, Request, Response } from 'express';
import { requireAdmin } from '../auth';
import type { BotClient } from '../../bot/client';
import type { GamesHubConfig } from '../../features/games-hub/games-hub.types';
import { GamesHubConfigValidationError, type GamesHubConfigService } from '../../features/games-hub/services/games-hub-config.service';
import type { GamesHubPanelService } from '../../features/games-hub/services/games-hub-panel.service';
import { describeCleanup, describeGamesHubError, gamesHubConfig, gamesHubPanels } from '../../features/games-hub/services/games-hub.runtime';

export interface GamesHubChannelOption {
  id: string;
  name: string;
}

export interface GamesHubRouteDeps {
  guildId: () => string | null;
  config: Pick<GamesHubConfigService, 'load' | 'update'>;
  panels: Pick<GamesHubPanelService, 'publishOrUpdatePanel' | 'removePanel' | 'cleanNow' | 'status'>;
  channels: (guildId: string) => Promise<GamesHubChannelOption[]>;
}

type PanelSync = { outcome: 'none' | 'created' | 'updated' | 'moved' | 'removed' } | { outcome: 'failed'; error: string };

const HUB_CHANNEL_TYPES = new Set<ChannelType>([ChannelType.GuildText, ChannelType.GuildAnnouncement]);

function hubChannels(guild: Guild): GamesHubChannelOption[] {
  return [...guild.channels.cache.values()]
    .filter(channel => HUB_CHANNEL_TYPES.has(channel.type))
    .map(channel => ({ id: channel.id, name: channel.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function gamesHubRouteDeps(client: BotClient): GamesHubRouteDeps {
  return {
    guildId: () => process.env.GUILD_ID ?? null,
    config: gamesHubConfig,
    panels: gamesHubPanels(client),
    channels: async guildId => {
      const guild = client.guilds.cache.get(guildId);
      return guild ? hubChannels(guild) : [];
    },
  };
}

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

function patchedChannelId(body: unknown): string | null {
  if (typeof body !== 'object' || body === null) return null;
  const value = (body as Record<string, unknown>).channelId;
  return typeof value === 'string' && value !== '' ? value : null;
}

export default function gamesHubRoute(client: BotClient, deps: GamesHubRouteDeps = gamesHubRouteDeps(client)): Router {
  const router = Router();

  function guildOf(res: Response): string | null {
    const guildId = deps.guildId();
    if (!guildId) res.status(503).json({ error: 'GUILD_ID absent : serveur Discord inconnu' });
    return guildId;
  }

  async function snapshot(guildId: string, config?: GamesHubConfig) {
    const current = config ?? (await deps.config.load(guildId));
    const [panel, channels] = await Promise.all([deps.panels.status(guildId, current), deps.channels(guildId)]);
    return { config: current.settings, panel, channels };
  }

  async function syncPanel(guildId: string, before: GamesHubConfig, after: GamesHubConfig): Promise<PanelSync> {
    if (before.settings.channelId === after.settings.channelId) return { outcome: 'none' };
    const status = await deps.panels.status(guildId, after);
    if (!status.published) return { outcome: 'none' };
    try {
      if (!after.settings.channelId) return { outcome: (await deps.panels.removePanel(guildId)) ? 'removed' : 'none' };
      return { outcome: await deps.panels.publishOrUpdatePanel(guildId) };
    } catch (error) {
      return { outcome: 'failed', error: describeGamesHubError(error, after.settings.channelId) ?? errorMessage(error) };
    }
  }

  router.get('/api/games-hub/config', requireAdmin, async (_req: Request, res: Response): Promise<void> => {
    const guildId = guildOf(res);
    if (!guildId) return;
    res.json(await snapshot(guildId));
  });

  router.put('/api/games-hub/config', requireAdmin, async (req: Request, res: Response): Promise<void> => {
    const guildId = guildOf(res);
    if (!guildId) return;
    const channelId = patchedChannelId(req.body);
    if (channelId && !(await deps.channels(guildId)).some(channel => channel.id === channelId)) {
      res.status(400).json({ error: `Salon textuel introuvable sur le serveur : ${channelId}` });
      return;
    }
    const before = await deps.config.load(guildId);
    let after: GamesHubConfig;
    try {
      after = await deps.config.update(guildId, req.body);
    } catch (error) {
      if (!(error instanceof GamesHubConfigValidationError)) throw error;
      res.status(400).json({ error: error.message, errors: error.errors });
      return;
    }
    const panelSync = await syncPanel(guildId, before, after);
    res.json({ ...(await snapshot(guildId)), panelSync });
  });

  router.post('/api/games-hub/panel/publish', requireAdmin, async (_req: Request, res: Response): Promise<void> => {
    const guildId = guildOf(res);
    if (!guildId) return;
    try {
      const outcome = await deps.panels.publishOrUpdatePanel(guildId);
      res.json({ outcome, ...(await snapshot(guildId)) });
    } catch (error) {
      const { settings } = await deps.config.load(guildId);
      const message = describeGamesHubError(error, settings.channelId);
      res.status(message ? 400 : 502).json({ error: message ?? `Publication impossible : ${errorMessage(error)}` });
    }
  });

  router.post('/api/games-hub/clean', requireAdmin, async (_req: Request, res: Response): Promise<void> => {
    const guildId = guildOf(res);
    if (!guildId) return;
    try {
      const { cleanup, panel } = await deps.panels.cleanNow(guildId);
      res.json({ cleanup, panelOutcome: panel, summary: describeCleanup(cleanup), ...(await snapshot(guildId)) });
    } catch (error) {
      const { settings } = await deps.config.load(guildId);
      const message = describeGamesHubError(error, settings.channelId);
      res.status(message ? 400 : 502).json({ error: message ?? `Nettoyage impossible : ${errorMessage(error)}` });
    }
  });

  return router;
}
