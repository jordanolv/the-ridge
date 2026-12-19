import { ActivityPacksService, isPackTier } from '../../../features/activity/services/activity-packs.service';
import { packOpenings } from '../../../features/activity/services/pack-opening.runtime';
import { isRequestId } from '../../../features/activity/services/pack-opening.service';
import { packPublications } from '../../../features/activity/services/pack-publication.runtime';
import { activityUser, defineActivityEndpoints, requireActivityUser } from './activity-endpoints';

export default defineActivityEndpoints((router, { client }) => {
  router.get('/api/activity/packs', requireActivityUser, async (_req, res) => {
    res.json(await ActivityPacksService.tiers(activityUser(res).id));
  });

  router.post('/api/activity/packs/open', requireActivityUser, async (req, res) => {
    const { tier, instanceId, requestId } = req.body ?? {};
    if (!isPackTier(tier) || !isRequestId(requestId)) {
      res.status(400).json({ error: 'Demande d’ouverture invalide' });
      return;
    }
    res.json(await ActivityPacksService.open(activityUser(res), tier, requestId, typeof instanceId === 'string' ? instanceId : null));
  });

  router.post('/api/activity/packs/openings/:openingId/revealed', requireActivityUser, async (req, res) => {
    const opening = await packOpenings().find(String(req.params.openingId));
    if (!opening || opening.userId !== activityUser(res).id) {
      res.status(404).json({ error: 'Ouverture inconnue' });
      return;
    }
    res.status(202).json({ ok: true });
    void packPublications(client)
      .reveal(opening.openingId)
      .catch(error => console.error(`[Activity] publication du pack ${opening.openingId} :`, error));
  });
});
