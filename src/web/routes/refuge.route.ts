import { ChannelType, type Guild } from 'discord.js';
import { Router, Request, RequestHandler, Response } from 'express';
import { requireAdmin } from '../auth';
import { BotClient } from '../../bot/client';
import { activeRefugeActionKeys, activeRefugeSections } from '../../features/refuge/refuge-panel.catalog';
import { REFUGE_TARGET_CHANNELS, type RefugeConfig } from '../../features/refuge/refuge.types';
import { DESCRIPTION_MAX_LENGTH, MAX_COOLDOWN_SECONDS, MAX_MILESTONES, SNOWFLAKE, TITLE_MAX_LENGTH } from '../../features/refuge/services/refuge-config.rules';
import { RefugeConfigValidationError, type RefugeConfigService } from '../../features/refuge/services/refuge-config.service';
import type { RefugePanelService } from '../../features/refuge/services/refuge-panel.service';
import { MAX_BUTTONS_PER_ROW, MAX_PANEL_ROWS } from '../../features/refuge/services/refuge-panel.view';
import { describePanelError, refugeConfig, refugePanels } from '../../features/refuge/services/refuge.runtime';

import type { PanelSync, RefugeAdminSnapshot, RefugeChannelOption, RefugeCatalogView } from '../admin/admin-sections.types';

export type { RefugeChannelOption };

export interface RefugeRouteDeps {
  guildId: () => string | null;
  config: Pick<RefugeConfigService, 'load' | 'update' | 'targetChannels'>;
  panels: Pick<RefugePanelService, 'publishOrUpdatePanel' | 'removePanel' | 'status'>;
  channels: (guildId: string) => Promise<RefugeChannelOption[]>;
}

const CHANNEL_KINDS: Partial<Record<ChannelType, RefugeChannelOption['kind']>> = {
  [ChannelType.GuildText]: 'text',
  [ChannelType.GuildAnnouncement]: 'announcement',
  [ChannelType.PublicThread]: 'thread',
  [ChannelType.AnnouncementThread]: 'thread',
};

async function guildChannels(guild: Guild): Promise<RefugeChannelOption[]> {
  const active = await guild.channels.fetchActiveThreads().catch(() => null);
  const all = [...guild.channels.cache.values(), ...(active?.threads.values() ?? [])];
  const seen = new Set<string>();
  return all
    .flatMap(channel => {
      const kind = CHANNEL_KINDS[channel.type];
      if (!kind || seen.has(channel.id)) return [];
      seen.add(channel.id);
      const parentName = channel.isThread() ? channel.parent?.name ?? null : null;
      return [{ id: channel.id, name: channel.name, kind, parentName }];
    })
    .sort((a, b) => (a.parentName ?? a.name).localeCompare(b.parentName ?? b.name) || Number(a.kind === 'thread') - Number(b.kind === 'thread') || a.name.localeCompare(b.name));
}

export function refugeRouteDeps(client: BotClient): RefugeRouteDeps {
  return {
    guildId: () => process.env.GUILD_ID ?? null,
    config: refugeConfig,
    panels: refugePanels(client),
    channels: async guildId => {
      const guild = client.guilds.cache.get(guildId);
      return guild ? guildChannels(guild) : [];
    },
  };
}

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

function refugeCatalog(): RefugeCatalogView {
  return {
    sections: activeRefugeSections(),
    actions: activeRefugeActionKeys(),
    limits: {
      maxRows: MAX_PANEL_ROWS,
      maxButtonsPerRow: MAX_BUTTONS_PER_ROW,
      titleMaxLength: TITLE_MAX_LENGTH,
      descriptionMaxLength: DESCRIPTION_MAX_LENGTH,
      maxCooldownSeconds: MAX_COOLDOWN_SECONDS,
      maxMilestones: MAX_MILESTONES,
    },
  };
}

function patchedChannelIds(body: unknown): string[] {
  if (typeof body !== 'object' || body === null) return [];
  const record = body as Record<string, unknown>;
  return ['panelChannelId', ...REFUGE_TARGET_CHANNELS].map(key => record[key]).filter((value): value is string => typeof value === 'string' && SNOWFLAKE.test(value));
}

export function registerRefugeRoutes(router: Router, base: string, deps: RefugeRouteDeps, ...guards: RequestHandler[]): void {
  function guildOf(res: Response): string | null {
    const guildId = deps.guildId();
    if (!guildId) res.status(503).json({ error: 'GUILD_ID absent : serveur Discord inconnu' });
    return guildId;
  }

  async function snapshot(guildId: string, config?: RefugeConfig): Promise<RefugeAdminSnapshot> {
    const current = config ?? (await deps.config.load(guildId));
    const [panel, targets, channels] = await Promise.all([
      deps.panels.status(guildId, current),
      deps.config.targetChannels(current.settings),
      deps.channels(guildId),
    ]);
    return { config: current.settings, panel, targets, channels, catalog: refugeCatalog() };
  }

  async function syncPublishedPanel(guildId: string, before: RefugeConfig, after: RefugeConfig): Promise<PanelSync> {
    const status = await deps.panels.status(guildId, after);
    if (!status.published || status.upToDate) return { outcome: 'none' };
    try {
      if (!after.settings.panelChannelId) return { outcome: (await deps.panels.removePanel(guildId)) ? 'removed' : 'none' };
      return { outcome: await deps.panels.publishOrUpdatePanel(guildId) };
    } catch (error) {
      return { outcome: 'failed', error: describePanelError(error, after.settings.panelChannelId ?? before.panel.channelId) ?? errorMessage(error) };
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
    const known = new Set((await deps.channels(guildId)).map(channel => channel.id));
    const unknown = patchedChannelIds(req.body).filter(id => !known.has(id));
    if (unknown.length) { res.status(400).json({ error: `Salon introuvable sur le serveur : ${unknown.join(', ')}` }); return; }

    const before = await deps.config.load(guildId);
    let after: RefugeConfig;
    try {
      after = await deps.config.update(guildId, req.body);
    } catch (error) {
      if (!(error instanceof RefugeConfigValidationError)) throw error;
      res.status(400).json({ error: error.message, errors: error.errors });
      return;
    }
    const panelSync = await syncPublishedPanel(guildId, before, after);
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
      const message = describePanelError(error, settings.panelChannelId);
      res.status(message ? 400 : 502).json({ error: message ?? `Publication impossible : ${errorMessage(error)}` });
    }
  });

  router.delete(`${base}/panel`, ...guards, async (_req: Request, res: Response): Promise<void> => {
    const guildId = guildOf(res);
    if (!guildId) return;
    try {
      const removed = await deps.panels.removePanel(guildId);
      res.json({ removed, ...(await snapshot(guildId)) });
    } catch (error) {
      const message = describePanelError(error, null);
      res.status(message ? 400 : 502).json({ error: message ?? `Retrait impossible : ${errorMessage(error)}` });
    }
  });
}

export default function refugeRoute(client: BotClient, deps: RefugeRouteDeps = refugeRouteDeps(client)): Router {
  const router = Router();
  registerRefugeRoutes(router, '/api/refuge', deps, requireAdmin);
  return router;
}
