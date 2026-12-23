import { TcgActivityService } from '../../../features/tcg/services/tcg-activity.service';
import { tcgPublications } from '../../../features/tcg/services/tcg-boosters.runtime';
import { isTcgRequestId } from '../../../features/tcg/services/tcg-opening.service';
import { TCG_MAX_PURCHASE_QUANTITY } from '../../../features/tcg/services/tcg-purchase.service';
import { getGuildId } from '../../../shared/guild';
import { guildMembers } from '../../../features/activity/services/activity-members.runtime';
import { activityUser, defineActivityEndpoints, requireActivityMember, requireActivityUser } from './activity-endpoints';
import { isObjectIdString } from '../../../shared/utils/mongo';

const OPENING_ID = /^[0-9a-f]{24}$/;
const SOURCES = ['stock', 'transition'] as const;

const isQuantity = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= TCG_MAX_PURCHASE_QUANTITY;
const isSource = (value: unknown): value is (typeof SOURCES)[number] => SOURCES.includes(value as (typeof SOURCES)[number]);

export default defineActivityEndpoints((router, { client }) => {
  const player = [requireActivityUser, requireActivityMember(guildMembers(client))];

  router.get('/api/activity/tcg', ...player, async (_req, res) => {
    res.json(await TcgActivityService.summary(getGuildId(), activityUser(res).id));
  });

  router.post('/api/activity/tcg/weekly/claim', ...player, async (_req, res) => {
    res.json(await TcgActivityService.claimWeekly(getGuildId(), activityUser(res).id));
  });

  router.post('/api/activity/tcg/duplicates/recycle', ...player, async (_req, res) => {
    res.json(await TcgActivityService.recycle(getGuildId(), activityUser(res).id));
  });

  router.post('/api/activity/tcg/boosters/buy', ...player, async (req, res) => {
    const { boosterId, quantity, requestId } = req.body ?? {};
    if (!isObjectIdString(boosterId) || !isQuantity(quantity) || !isTcgRequestId(requestId)) {
      res.status(400).json({ error: 'Demande d’achat invalide' });
      return;
    }
    res.json(await TcgActivityService.buy(getGuildId(), activityUser(res).id, { boosterId, quantity, requestId }));
  });

  router.post('/api/activity/tcg/boosters/open', ...player, async (req, res) => {
    const { boosterId, source, requestId } = req.body ?? {};
    if (!isObjectIdString(boosterId) || !isSource(source) || !isTcgRequestId(requestId)) {
      res.status(400).json({ error: 'Demande d’ouverture invalide' });
      return;
    }
    res.json(await TcgActivityService.open(getGuildId(), activityUser(res).id, { boosterId, source, requestId }));
  });

  router.post('/api/activity/tcg/openings/:openingId/revealed', ...player, async (req, res) => {
    const openingId = String(req.params.openingId);
    if (!OPENING_ID.test(openingId) || !(await TcgActivityService.ownOpening(openingId, activityUser(res).id))) {
      res.status(404).json({ error: 'Ouverture inconnue' });
      return;
    }
    res.status(202).json({ ok: true });
    void tcgPublications(client)
      .reveal(openingId)
      .catch(error => console.error(`[TCG] publication de l'ouverture ${openingId} :`, error));
  });
});
