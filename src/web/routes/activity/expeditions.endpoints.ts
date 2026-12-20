import { isExpeditionCount } from '../../../features/activity/activity.types';
import { ActivityExpeditionsService } from '../../../features/activity/services/activity-expeditions.service';
import { expeditionPublications } from '../../../features/activity/services/expedition-publication.runtime';
import { isPackTier } from '../../../features/activity/services/activity-packs.service';
import { isRequestId } from '../../../features/activity/services/pack-opening.service';
import { peakHuntersGateway } from '../../../shared/peak-hunters';
import { activityUser, defineActivityEndpoints, requireActivityUser } from './activity-endpoints';

export default defineActivityEndpoints((router, { client }) => {
  router.get('/api/activity/expeditions', requireActivityUser, async (_req, res) => {
    res.json(await ActivityExpeditionsService.summary(activityUser(res).id));
  });

  router.post('/api/activity/expeditions/launch', requireActivityUser, async (req, res) => {
    const { tier, requestId, count = 1 } = req.body ?? {};
    if (!isPackTier(tier) || !isRequestId(requestId) || !isExpeditionCount(count)) {
      res.status(400).json({ error: 'Demande d’expédition invalide' });
      return;
    }
    res.json(
      await ActivityExpeditionsService.launch(activityUser(res).id, { tier, requestId, count }, peakHuntersGateway, expedition =>
        expeditionPublications(client).publish(expedition),
      ),
    );
  });
});
