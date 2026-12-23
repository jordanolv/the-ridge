import { activityStats } from '../../../features/activity/services/activity-stats.runtime';
import { activityUser, defineActivityEndpoints, requireActivityUser } from './activity-endpoints';

export default defineActivityEndpoints((router, { client }) => {
  router.get('/api/activity/stats', requireActivityUser, async (req, res) => {
    const outcome = await activityStats(client).summary(activityUser(res), { userId: req.query.userId, period: req.query.period });
    res.set('Cache-Control', 'no-store');
    if ('error' in outcome) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    res.json(outcome);
  });

  router.get('/api/activity/stats/members', requireActivityUser, async (_req, res) => {
    res.set('Cache-Control', 'no-store').json(await activityStats(client).members(activityUser(res)));
  });
});
