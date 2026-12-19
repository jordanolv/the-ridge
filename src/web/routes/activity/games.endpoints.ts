import { ActivityGamesService } from '../../../features/activity/services/activity-games.runtime';
import { activityUser, defineActivityEndpoints, requireActivityUser } from './activity-endpoints';

export default defineActivityEndpoints((router, { client }) => {
  router.get('/api/activity/games', requireActivityUser, async (_req, res) => {
    const summary = await ActivityGamesService.summary(client, activityUser(res).id);
    res.set('Cache-Control', 'no-store').json(summary);
  });
});
