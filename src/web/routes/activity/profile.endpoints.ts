import { ActivityProfileService } from '../../../features/activity/services/activity-profile.service';
import { activityUser, defineActivityEndpoints, requireActivityUser } from './activity-endpoints';

export default defineActivityEndpoints(router => {
  router.get('/api/activity/profile', requireActivityUser, async (_req, res) => {
    res.set('Cache-Control', 'private, no-store').json(await ActivityProfileService.summary(activityUser(res)));
  });
});
