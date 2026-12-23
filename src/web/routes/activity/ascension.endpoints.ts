import { AscensionService } from '../../../features/ascension/services/ascension.service';
import { activityUser, defineActivityEndpoints, requireActivityUser } from './activity-endpoints';

export default defineActivityEndpoints(router => {
  router.post('/api/activity/ascension/start', requireActivityUser, (_req, res) => {
    res.set('Cache-Control', 'no-store').json(AscensionService.start(activityUser(res)));
  });

  router.post('/api/activity/ascension/finish', requireActivityUser, async (req, res) => {
    const { runId, timeMs } = req.body ?? {};
    res.set('Cache-Control', 'no-store').json(await AscensionService.finish(activityUser(res), runId, timeMs));
  });

  router.get('/api/activity/ascension/leaderboard', requireActivityUser, async (_req, res) => {
    res.json(await AscensionService.leaderboard(activityUser(res).id));
  });
});
