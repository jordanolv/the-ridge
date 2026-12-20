import { ActivityStatsService } from '../../../features/activity/services/activity-stats.service';
import { activityUser, defineActivityEndpoints, requireActivityUser } from './activity-endpoints';

export default defineActivityEndpoints(router => {
  router.get('/api/activity/leaderboards', requireActivityUser, async (_req, res) => {
    const user = activityUser(res);
    res.json(await ActivityStatsService.leaderboards(user.id, user.username));
  });
});
