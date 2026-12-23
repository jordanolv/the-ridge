import { activityMemberProfiles } from '../../../features/activity/services/activity-member-profile.runtime';
import { ActivityProfileService } from '../../../features/activity/services/activity-profile.service';
import { activityUser, defineActivityEndpoints, requireActivityUser } from './activity-endpoints';

export default defineActivityEndpoints((router, { client }) => {
  router.get('/api/activity/profile', requireActivityUser, async (_req, res) => {
    res.set('Cache-Control', 'private, no-store').json(await ActivityProfileService.summary(activityUser(res)));
  });

  router.get('/api/activity/members/:id/profile', requireActivityUser, async (req, res) => {
    res.set('Cache-Control', 'private, no-store').json(await activityMemberProfiles(client).summary(activityUser(res), req.params.id));
  });
});
