import { ActivityHomeService } from '../../../features/activity/services/activity-home.service';
import { activityUser, defineActivityEndpoints, requireActivityUser } from './activity-endpoints';

export default defineActivityEndpoints((router, { client }) => {
  router.get('/api/activity/home', requireActivityUser, async (_req, res) => {
    res.json(await ActivityHomeService.summary(activityUser(res), client));
  });
});
