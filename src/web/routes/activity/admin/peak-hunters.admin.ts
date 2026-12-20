import { sendAdminResult } from '../../../admin/admin-result';
import { defineActivityAdminEndpoints } from './activity-admin-endpoints';

export default defineActivityAdminEndpoints((router, { services: { peakHunters } }) => {
  router.get('/peak-hunters', async (_req, res) => {
    res.json(await peakHunters.overview());
  });

  router.post('/peak-hunters/toggle', async (_req, res) => {
    res.json(await peakHunters.toggle());
  });

  router.post('/peak-hunters/spawn', async (_req, res) => {
    sendAdminResult(res, await peakHunters.spawn());
  });

  router.post('/peak-hunters/give-expeditions', async (req, res) => {
    sendAdminResult(res, await peakHunters.giveExpeditions(req.body?.tier, req.body?.amount));
  });
});
