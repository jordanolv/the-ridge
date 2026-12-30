import type { SaveBioResult } from '../../../features/activity/my-profile.types';
import { myProfileSummary, saveMyBio } from '../../../features/activity/services/activity-my-profile';
import { myProfileDeps } from '../../../features/activity/services/activity-my-profile.runtime';
import { guildMembers } from '../../../features/activity/services/activity-members.runtime';
import { activityUser, defineActivityEndpoints, requireActivityMember, requireActivityUser } from './activity-endpoints';

const saveBioStatus = (result: SaveBioResult) => {
  if ('reason' in result) return result.reason === 'no-account' ? 404 : 400;
  return 200;
};

export default defineActivityEndpoints((router, { client }) => {
  const player = [requireActivityUser, requireActivityMember(guildMembers(client))];

  router.get('/api/activity/me', ...player, async (_req, res) => {
    res.set('Cache-Control', 'private, no-store').json(await myProfileSummary(activityUser(res).id, myProfileDeps));
  });

  router.post('/api/activity/me/bio', ...player, async (req, res) => {
    const result = await saveMyBio(activityUser(res).id, (req.body as { bio?: unknown } | undefined)?.bio, myProfileDeps);
    res.set('Cache-Control', 'private, no-store').status(saveBioStatus(result)).json(result);
  });
});
