import path from 'path';
import { Router, Request, Response, NextFunction } from 'express';
import { BotClient } from '../../bot/client';
import { ActivityAuthService } from '../../features/activity/services/activity-auth.service';
import { ActivityHomeService } from '../../features/activity/services/activity-home.service';
import { ActivityPacksService, isPackTier } from '../../features/activity/services/activity-packs.service';
import { ActivityCollectionService } from '../../features/activity/services/activity-collection.service';
import { ActivityStatsService } from '../../features/activity/services/activity-stats.service';
import { ActivityPartiesService } from '../../features/activity/services/activity-parties.service';
import { isMountainImageSize, mountainImageSource } from '../../features/activity/services/mountain-image';
import { MountainService } from '../../features/peak-hunters/services/mountain.service';
import { AscensionService } from '../../features/ascension/services/ascension.service';
import type { ActivityConfig, ActivityUser } from '../../features/activity/activity.types';
import { defaultTheme } from '../../features/user/services/profile-card/engine/themes';
import { fetchImage } from '../../features/user/services/profile-card/engine/remote-image';

const MAPBOX_PROXY = '/api/activity/mapbox/';

const BRAND_ASSETS: Record<string, () => string> = {
  logo: () => path.join(process.cwd(), 'assets/profile-card/logo.png'),
  background: () => defaultTheme().background,
};

function activityUser(res: Response): ActivityUser {
  return res.locals.activityUser;
}

async function requireActivityUser(req: Request, res: Response, next: NextFunction): Promise<void> {
  const token = req.headers.authorization?.replace(/^Bearer /, '');
  const user = token ? await ActivityAuthService.identify(token).catch(() => null) : null;
  if (!user) {
    res.status(401).json({ error: 'Session Discord invalide' });
    return;
  }
  res.locals.activityUser = user;
  next();
}

/**
 * API de l'Activity Discord. Tout passe par ce domaine, y compris les images : la CSP
 * d'une Activity bloque les requêtes vers des domaines non déclarés dans ses URL mappings.
 */
export default function activityRoute(client: BotClient): Router {
  const router = Router();

  router.get('/api/activity/config', (_req, res) => {
    const config: ActivityConfig = { clientId: ActivityAuthService.clientId(), mapboxToken: process.env.MAPBOX_TOKEN ?? null };
    res.json(config);
  });

  router.post('/api/activity/token', async (req, res) => {
    const code = typeof req.body?.code === 'string' ? req.body.code : null;
    const accessToken = code ? await ActivityAuthService.exchangeCode(code).catch(() => null) : null;
    if (!accessToken) {
      res.status(400).json({ error: 'Code Discord invalide' });
      return;
    }
    res.json({ access_token: accessToken });
  });

  router.get('/api/activity/brand/:asset', (req, res) => {
    const file = BRAND_ASSETS[req.params.asset];
    if (!file) {
      res.sendStatus(404);
      return;
    }
    res.set('Cache-Control', 'public, max-age=3600').sendFile(file());
  });

  router.get('/api/activity/avatar/:userId', async (req, res) => {
    const user = await client.users.fetch(req.params.userId).catch(() => null);
    const image = user ? await fetchImage(user.displayAvatarURL({ extension: 'png', size: 256 })) : null;
    if (!image) {
      res.sendStatus(404);
      return;
    }
    res.set('Cache-Control', 'public, max-age=600').type('png').send(image);
  });

  router.get('/api/activity/home', requireActivityUser, async (_req, res) => {
    res.json(await ActivityHomeService.summary(activityUser(res)));
  });

  router.get('/api/activity/packs', requireActivityUser, async (_req, res) => {
    res.json(await ActivityPacksService.tiers(activityUser(res).id));
  });

  router.post('/api/activity/packs/open', requireActivityUser, async (req, res) => {
    const { tier, instanceId } = req.body ?? {};
    if (!isPackTier(tier)) {
      res.status(400).json({ error: 'Pack inconnu' });
      return;
    }
    res.json(await ActivityPacksService.open(activityUser(res), tier, typeof instanceId === 'string' ? instanceId : null));
  });

  router.get('/api/activity/collection', requireActivityUser, async (_req, res) => {
    res.json(await ActivityCollectionService.summary(activityUser(res).id));
  });

  router.get('/api/activity/stats', requireActivityUser, async (_req, res) => {
    const user = activityUser(res);
    res.json(await ActivityStatsService.summary(user.id, user.username));
  });

  router.get('/api/activity/parties', requireActivityUser, async (_req, res) => {
    res.json(await ActivityPartiesService.summary(activityUser(res).id));
  });

  router.post('/api/activity/ascension/start', requireActivityUser, (_req, res) => {
    res.json(AscensionService.start(activityUser(res)));
  });

  router.post('/api/activity/ascension/finish', requireActivityUser, async (req, res) => {
    const { runId, timeMs } = req.body ?? {};
    res.json(await AscensionService.finish(activityUser(res), runId, timeMs));
  });

  router.get('/api/activity/ascension/leaderboard', requireActivityUser, async (_req, res) => {
    res.json(await AscensionService.leaderboard(activityUser(res).id));
  });

  router.get('/api/activity/parties/:id/image', async (req, res) => {
    const url = await ActivityPartiesService.imageUrl(req.params.id);
    const image = url ? await fetchImage(url) : null;
    if (!image) {
      res.sendStatus(404);
      return;
    }
    res.set('Cache-Control', 'public, max-age=3600').type(url!.match(/\.png(\?|$)/i) ? 'png' : 'jpg').send(image);
  });

  router.get('/api/activity/mountains/:id/image', async (req, res) => {
    const mountain = MountainService.getById(req.params.id);
    const size = isMountainImageSize(req.query.size) ? req.query.size : 'full';
    const image = mountain ? await fetchImage(mountainImageSource(mountain.image, size)) : null;
    if (!image) {
      res.sendStatus(404);
      return;
    }
    res.set('Cache-Control', 'public, max-age=86400').type('jpg').send(image);
  });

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
