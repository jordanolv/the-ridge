import { ActivityChangelogService } from '../../../features/activity/services/activity-changelog.service';
import { activityUser, defineActivityEndpoints, requireActivityUser } from './activity-endpoints';

export default defineActivityEndpoints((router, { client }) => {
  router.get('/api/activity/changelog', requireActivityUser, async (_req, res) => {
    res.json(await ActivityChangelogService.summary(activityUser(res), client));
  });
});
