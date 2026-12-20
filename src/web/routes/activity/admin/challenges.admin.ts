import type { ChallengeProofDecision } from '../../../admin/admin-sections.types';
import { displayName, registerChallengeRoutes } from '../../challenges.route';
import { activityUser } from '../activity-endpoints';
import { defineActivityAdminEndpoints } from './activity-admin-endpoints';

const DECISIONS: readonly ChallengeProofDecision[] = ['validate', 'refuse'];

export default defineActivityAdminEndpoints((router, { client, services }) => {
  router.post('/challenges/proofs/:proofId/review', async (req, res) => {
    const action = req.body?.action;
    if (!DECISIONS.includes(action)) {
      res.status(400).json({ error: 'Décision attendue : validate ou refuse' });
      return;
    }
    const actor = { id: activityUser(res).id, isAdmin: true, roleIds: [] };
    const result = await services.challenges().review.review({ proofId: String(req.params.proofId), action, actor });
    const message = result.message.replace(/<@!?(\d+)>/g, (_, id: string) => `@${displayName(client, id)}`);
    if (result.ok) res.json({ ok: true, message });
    else res.status(409).json({ error: message });
  });

  registerChallengeRoutes(router, '/challenges', client, services.challenges);
});
