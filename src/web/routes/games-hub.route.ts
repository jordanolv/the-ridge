import { ChannelType, type Guild } from 'discord.js';
import { Router, Request, RequestHandler, Response } from 'express';
import { requireAdmin } from '../auth';
import type { BotClient } from '../../bot/client';
import type { GamesHubConfig } from '../../features/games-hub/games-hub.types';
import { GamesHubConfigValidationError, type GamesHubConfigService } from '../../features/games-hub/services/games-hub-config.service';
import type { GamesHubPanelService } from '../../features/games-hub/services/games-hub-panel.service';
import { describeCleanup, describeGamesHubError, gamesHubConfig, gamesHubPanels } from '../../features/games-hub/services/games-hub.runtime';
import { refugeConfig } from '../../features/refuge/services/refuge.runtime';

import type { GamesHubAdminSnapshot, GamesHubChannelOption, PanelSync } from '../admin/admin-sections.types';

export type { GamesHubChannelOption };

export interface GamesHubRouteDeps {
  guildId: () => string | null;
  config: Pick<GamesHubConfigService, 'load' | 'update'>;
  panels: Pick<GamesHubPanelService, 'publishOrUpdatePanel' | 'removePanel' | 'cleanNow' | 'status'>;
  channels: (guildId: string) => Promise<GamesHubChannelOption[]>;
  refugeChannelId: (guildId: string) => Promise<string | null>;
}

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
    refugeChannelId: async guildId => (await refugeConfig.load(guildId)).settings.panelChannelId,
  };
}

const SHARED_WITH_REFUGE =
  'Le panneau du Refuge est dans ce même salon. Le nettoyage de minuit ne le supprime pas, mais il sera vite noyé sous les messages des jeux : un salon à part est préférable.';

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

function patchedChannelId(body: unknown): string | null {
  if (typeof body !== 'object' || body === null) return null;
  const value = (body as Record<string, unknown>).channelId;
  return typeof value === 'string' && value !== '' ? value : null;
}

export function registerGamesHubRoutes(router: Router, base: string, deps: GamesHubRouteDeps, ...guards: RequestHandler[]): void {
  function guildOf(res: Response): string | null {
    const guildId = deps.guildId();
    if (!guildId) res.status(503).json({ error: 'GUILD_ID absent : serveur Discord inconnu' });
    return guildId;
  }

  async function snapshot(guildId: string, config?: GamesHubConfig): Promise<GamesHubAdminSnapshot> {
    const current = config ?? (await deps.config.load(guildId));
    const [panel, channels, refugeChannelId] = await Promise.all([
      deps.panels.status(guildId, current),
      deps.channels(guildId),
      deps.refugeChannelId(guildId),
    ]);
    const channelWarning = current.settings.channelId && current.settings.channelId === refugeChannelId ? SHARED_WITH_REFUGE : null;
    return { config: current.settings, panel, channels, channelWarning };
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

  router.get(`${base}/config`, ...guards, async (_req: Request, res: Response): Promise<void> => {
    const guildId = guildOf(res);
    if (!guildId) return;
    res.json(await snapshot(guildId));
  });

  router.put(`${base}/config`, ...guards, async (req: Request, res: Response): Promise<void> => {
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

  router.post(`${base}/panel/publish`, ...guards, async (_req: Request, res: Response): Promise<void> => {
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

  router.post(`${base}/clean`, ...guards, async (_req: Request, res: Response): Promise<void> => {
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
}

export default function gamesHubRoute(client: BotClient, deps: GamesHubRouteDeps = gamesHubRouteDeps(client)): Router {
  const router = Router();
  registerGamesHubRoutes(router, '/api/games-hub', deps, requireAdmin);
  return router;
}
