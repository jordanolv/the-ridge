import type { BotClient } from '../../../bot/client';
import { changeParticipation, isPartyAction, type PartyActionDeps } from '../../../features/activity/services/activity-party-actions';
import { partyActionDeps } from '../../../features/activity/services/activity-party-actions.runtime';
import { activityUser, defineActivityEndpoints, requireActivityUser } from './activity-endpoints';

export const partyActionEndpoints = (depsFor: (client: BotClient) => PartyActionDeps) =>
  defineActivityEndpoints((router, { client }) => {
    const deps = depsFor(client);
    router.post('/api/activity/parties/:id/:action', requireActivityUser, async (req, res) => {
      const { id, action } = req.params;
      if (typeof id !== 'string' || !isPartyAction(action)) {
        res.sendStatus(404);
        return;
      }
      res.set('Cache-Control', 'no-store').json(await changeParticipation(action, id, activityUser(res).id, deps));
    });
  });

export default partyActionEndpoints(partyActionDeps);
