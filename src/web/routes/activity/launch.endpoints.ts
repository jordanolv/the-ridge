import type { ActivityLaunchContext } from '../../../features/activity/activity.types';
import { resolveActivityContextWith } from '../../../features/activity/services/activity-context.runtime';
import { activityLaunchIntents } from '../../../features/activity/services/activity-launch.runtime';
import { activityUser, defineActivityEndpoints, requireActivityUser } from './activity-endpoints';

export default defineActivityEndpoints((router, { client }) => {
  router.get('/api/activity/launch-context', requireActivityUser, async (req, res) => {
    const user = activityUser(res);
    const { instanceId, guildId, channelId } = req.query;
    const context = await resolveActivityContextWith(client, user.id, { instanceId, guildId, channelId });
    const body: ActivityLaunchContext = { target: context.status === 'ok' ? activityLaunchIntents.consume(user.id, context.scope) : null };
    res.set('Cache-Control', 'no-store').json(body);
  });
});
