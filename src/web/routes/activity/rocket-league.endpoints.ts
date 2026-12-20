import type { Router } from 'express';
import type { RlRegistrationFailureReason, RlTournamentAction } from '../../../features/activity/rocket-league.types';
import { activityRocketLeagueService } from '../../../features/activity/services/activity-rocket-league.runtime';
import type { ActivityRocketLeagueService } from '../../../features/activity/services/activity-rocket-league.service';
import { activityUser, defineActivityEndpoints, requireActivityUser } from './activity-endpoints';
import { isRocketLeagueEnabled } from '../../../shared/config/features';

const VALID_ACTIONS = new Set<RlTournamentAction>(['join', 'second', 'leave']);

const FAILURE_STATUS: Record<RlRegistrationFailureReason, number> = {
  forbidden: 403,
  unknown: 404,
  closed: 409,
  'second-chance-closed': 409,
  'no-second-chance': 409,
};

function parseIndex(raw: string): number {
  if (!/^\d{1,3}$/.test(raw)) return -1;
  return Number.parseInt(raw, 10);
}

export function registerRocketLeagueEndpoints(
  router: Router,
  getService: () => ActivityRocketLeagueService,
): void {
  router.get('/api/activity/rocket-league', requireActivityUser, async (_req, res) => {
    if (!isRocketLeagueEnabled()) {
      res.status(404).json({ error: 'Module Rocket League désactivé.' });
      return;
    }
    const result = await getService().summary(activityUser(res).id);
    res.set('Cache-Control', 'private, no-store');
    if (!result.ok) {
      res.status(403).json({ error: "Accès réservé aux membres du serveur." });
      return;
    }
    res.json(result.data);
  });

  router.post('/api/activity/rocket-league/tournaments/:id/registration', requireActivityUser, async (req, res) => {
    if (!isRocketLeagueEnabled()) {
      res.status(404).json({ ok: false, error: 'Module Rocket League désactivé.' });
      return;
    }
    const action = req.body?.action;
    res.set('Cache-Control', 'private, no-store');
    if (typeof action !== 'string' || !VALID_ACTIONS.has(action as RlTournamentAction)) {
      res.status(400).json({ ok: false, error: 'Action invalide' });
      return;
    }

    const result = await getService().register(activityUser(res).id, String(req.params.id), action as RlTournamentAction);
    if ('reason' in result) {
      res.status(FAILURE_STATUS[result.reason]).json(result);
      return;
    }
    res.json(result);
  });

  router.get('/api/activity/rocket-league/shop/:snapshotId/:section/:item/image', async (req, res) => {
    if (!isRocketLeagueEnabled()) {
      res.sendStatus(404);
      return;
    }
    const image = await getService().shopItemImage(
      String(req.params.snapshotId),
      parseIndex(String(req.params.section)),
      parseIndex(String(req.params.item)),
    );
    if (!image) {
      res.sendStatus(404);
      return;
    }
    res.set('Cache-Control', 'public, max-age=3600').type(image.contentType).send(image.data);
  });
}

export default defineActivityEndpoints((router, { client }) => {
  registerRocketLeagueEndpoints(router, () => activityRocketLeagueService(client));
});
