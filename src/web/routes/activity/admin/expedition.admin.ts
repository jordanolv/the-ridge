import { expeditionAdmin } from '../../../../features/expedition/services/expedition.runtime';
import { getGuildId } from '../../../../shared/guild';
import { defineActivityAdminEndpoints } from './activity-admin-endpoints';

export default defineActivityAdminEndpoints(router => {
  router.get('/expedition', async (_req, res) => {
    res.json(await expeditionAdmin.view(getGuildId()));
  });

  router.put('/expedition', async (req, res) => {
    const result = await expeditionAdmin.update(getGuildId(), req.body);
    if ('error' in result) res.status(400).json({ error: result.error });
    else res.json(result.view);
  });
});
