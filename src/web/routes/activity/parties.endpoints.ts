import { ActivityPartiesService } from '../../../features/activity/services/activity-parties.service';
import { fetchImage } from '../../../features/user/services/profile-card/engine/remote-image';
import { activityUser, defineActivityEndpoints, requireActivityUser } from './activity-endpoints';

export default defineActivityEndpoints(router => {
  router.get('/api/activity/parties', requireActivityUser, async (_req, res) => {
    res.json(await ActivityPartiesService.summary(activityUser(res).id));
  });

  router.get('/api/activity/parties/:id/image', async (req, res) => {
    const url = await ActivityPartiesService.imageUrl(req.params.id);
    const image = url ? await fetchImage(url) : null;
    if (!image) {
      res.sendStatus(404);
      return;
    }
    res.set('Cache-Control', 'public, max-age=3600').type(url!.match(/\.png(\?|$)/i) ? 'png' : 'jpg').send(image);
  });
});
