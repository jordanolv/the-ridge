import { ActivityPacksService, isPackTier } from '../../../features/activity/services/activity-packs.service';
import { activityUser, defineActivityEndpoints, requireActivityUser } from './activity-endpoints';

export default defineActivityEndpoints(router => {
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
});
