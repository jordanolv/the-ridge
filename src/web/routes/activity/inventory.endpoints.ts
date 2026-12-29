import type { BotClient } from '../../../bot/client';
import {
  buildInventorySummary,
  claimActivityDaily,
  equipInventoryTheme,
  readActivityDailyStatus,
  renderInventoryThemePreview,
  saveInventoryBagLayout,
  updateInventoryColorRole,
  type ActivityInventoryDeps,
} from '../../../features/activity/services/activity-inventory';
import { inventoryDeps } from '../../../features/activity/services/activity-inventory.runtime';
import { activityUser, defineActivityEndpoints, requireActivityUser } from './activity-endpoints';

export const inventoryEndpoints = (depsFor: (client: BotClient) => ActivityInventoryDeps) =>
  defineActivityEndpoints((router, { client }) => {
    const deps = depsFor(client);

    router.get('/api/activity/inventory', requireActivityUser, async (_req, res) => {
      res.set('Cache-Control', 'private, no-store').json(await buildInventorySummary(activityUser(res).id, deps));
    });

    router.get('/api/activity/daily', requireActivityUser, async (_req, res) => {
      res.set('Cache-Control', 'private, no-store').json(await readActivityDailyStatus(activityUser(res).id, deps));
    });

    router.post('/api/activity/daily/claim', requireActivityUser, async (_req, res) => {
      res.set('Cache-Control', 'private, no-store').json(await claimActivityDaily(activityUser(res), deps));
    });

    router.post('/api/activity/inventory/theme', requireActivityUser, async (req, res) => {
      const themeId = typeof req.body?.themeId === 'string' ? req.body.themeId.trim() : '';
      if (!themeId) {
        res.status(400).json({ error: 'Thème manquant' });
        return;
      }
      res.set('Cache-Control', 'private, no-store').json(await equipInventoryTheme(activityUser(res).id, themeId, deps));
    });

    router.post('/api/activity/inventory/layout', requireActivityUser, async (req, res) => {
      res.set('Cache-Control', 'private, no-store').json(await saveInventoryBagLayout(activityUser(res).id, req.body?.slots, deps));
    });

    router.get('/api/activity/inventory/themes/:id/preview', requireActivityUser, async (req, res) => {
      const id = typeof req.params.id === 'string' ? req.params.id : '';
      try {
        const result = await renderInventoryThemePreview(activityUser(res), id, deps);
        if ('reason' in result) {
          res.sendStatus(result.reason === 'unknown-theme' ? 404 : 403);
          return;
        }
        res.set('Cache-Control', 'private, no-store').type('png').send(result.png);
      } catch (error) {
        console.error('[Activity] Aperçu de thème impossible :', error);
        res.sendStatus(503);
      }
    });

    router.post('/api/activity/inventory/color-role', requireActivityUser, async (req, res) => {
      const primary = typeof req.body?.primary === 'string' ? req.body.primary : '';
      const secondary = req.body?.secondary;
      if (!primary.trim() || (secondary !== undefined && secondary !== null && typeof secondary !== 'string')) {
        res.status(400).json({ error: 'Couleur invalide' });
        return;
      }
      res
        .set('Cache-Control', 'private, no-store')
        .json(await updateInventoryColorRole(activityUser(res).id, { primary, secondary: secondary ?? null }, deps));
    });
  });

export default inventoryEndpoints(inventoryDeps);
