import { activityCollections } from '../../../features/activity/services/activity-collection.runtime';
import { isMountainImageSize, mountainImageSource } from '../../../features/activity/services/mountain-image';
import { MountainService } from '../../../features/peak-hunters/services/mountain.service';
import { fetchImage } from '../../../features/user/services/profile-card/engine/remote-image';
import { activityUser, defineActivityEndpoints, requireActivityUser } from './activity-endpoints';

export default defineActivityEndpoints((router, { client }) => {
  router.get('/api/activity/collection', requireActivityUser, async (req, res) => {
    res.set('Cache-Control', 'no-store').json(await activityCollections(client).summary(activityUser(res), req.query.userId));
  });

  router.get('/api/activity/mountains/:id/image', async (req, res) => {
    const mountain = MountainService.getById(req.params.id);
    const size = isMountainImageSize(req.query.size) ? req.query.size : 'full';
    const image = mountain ? await fetchImage(mountainImageSource(mountain.image, size)) : null;
    if (!image) {
      res.sendStatus(404);
      return;
    }
    res.set('Cache-Control', 'public, max-age=86400').type('jpg').send(image);
  });
});
