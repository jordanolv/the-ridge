import { Router, type Response } from 'express';
import type { User } from 'discord.js';
import { BotClient } from '../../bot/client';
import { ActivityAuthService } from '../../features/activity/services/activity-auth.service';
import { logActivityLaunch } from '../../features/activity/services/activity-launch-log.runtime';
import type { ActivityConfig } from '../../features/activity/activity.types';
import { getBranding } from '../../shared/config/branding';
import { getInstanceFeatures } from '../../shared/config/features';
import { CREAM } from '../../shared/visual-identity/palette';
import { mountainMark } from '../../shared/visual-identity/marks';
import { fetchImage } from '../../features/user/services/profile-card/engine/remote-image';
import { registerActivityEndpoints } from './activity/activity-endpoints';

const MAPBOX_PROXY = '/api/activity/mapbox/';

async function sendAvatar(res: Response, user: User | null): Promise<void> {
  const image = user ? await fetchImage(user.displayAvatarURL({ extension: 'png', size: 256 })) : null;
  if (!image) {
    res.sendStatus(404);
    return;
  }
  res.set('Cache-Control', 'public, max-age=600').type('png').send(image);
}

export interface ActivityRouteDeps {
  exchangeCode?: (code: string) => Promise<string | null>;
  logLaunch?: (accessToken: string) => Promise<unknown>;
}

/**
 * API de l'Activity Discord. Tout passe par ce domaine, y compris les images : la CSP
 * d'une Activity bloque les requêtes vers des domaines non déclarés dans ses URL mappings.
 */
export default function activityRoute(client: BotClient, deps: ActivityRouteDeps = {}): Router {
  const router = Router();
  const exchangeCode = deps.exchangeCode ?? (code => ActivityAuthService.exchangeCode(code));
  const logLaunch = deps.logLaunch ?? logActivityLaunch;

  router.get('/api/activity/config', (_req, res) => {
    const config: ActivityConfig = {
      clientId: process.env.DISCORD_CLIENT_ID?.trim() ?? '',
      mapboxToken: process.env.MAPBOX_TOKEN ?? null,
      branding: getBranding(),
      features: getInstanceFeatures(),
    };
    res.json(config);
  });

  router.post('/api/activity/token', async (req, res) => {
    const code = typeof req.body?.code === 'string' ? req.body.code : null;
    const accessToken = code ? await exchangeCode(code).catch(() => null) : null;
    if (!accessToken) {
      res.status(400).json({ error: 'Code Discord invalide' });
      return;
    }
    res.json({ access_token: accessToken });
    Promise.resolve()
      .then(() => logLaunch(accessToken))
      .catch(() => undefined);
  });

  router.get('/api/activity/brand/logo', (_req, res) => {
    res.set('Cache-Control', 'public, max-age=3600').type('svg').send(mountainMark(CREAM));
  });

  router.get('/api/activity/brand/avatar', (_req, res) => sendAvatar(res, client.user));

  router.get('/api/activity/avatar/:userId', async (req, res) => {
    sendAvatar(res, await client.users.fetch(req.params.userId).catch(() => null));
  });

  registerActivityEndpoints(router, { client });

  // Styles, tuiles et polices de Mapbox, relayés tels quels : `transformRequest` côté carte
  // réécrit `https://<sous-domaine>.mapbox.com/…` en `/api/activity/mapbox/<sous-domaine>/…`.
  router.all('/api/activity/mapbox/*path', async (req, res) => {
    const [subdomain, ...rest] = req.originalUrl.slice(MAPBOX_PROXY.length).split('/');
    if (subdomain !== 'api' || req.method !== 'GET') {
      res.sendStatus(204);
      return;
    }

    const upstream = await fetch(`https://api.mapbox.com/${rest.join('/')}`, { signal: AbortSignal.timeout(10_000) }).catch(() => null);
    if (!upstream) {
      res.sendStatus(502);
      return;
    }
    res.status(upstream.status);
    for (const header of ['content-type', 'cache-control', 'etag', 'last-modified']) {
      const value = upstream.headers.get(header);
      if (value) res.set(header, value);
    }
    res.send(Buffer.from(await upstream.arrayBuffer()));
  });

  return router;
}
