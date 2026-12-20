import { sendAdminResult } from '../../../admin/admin-result';
import { defineActivityAdminEndpoints } from './activity-admin-endpoints';

export default defineActivityAdminEndpoints((router, { services: { settings } }) => {
  router.get('/config', async (_req, res) => {
    res.json(await settings.config());
  });

  router.post('/config/:feature', async (req, res) => {
    sendAdminResult(res, await settings.updateFeature(String(req.params.feature ?? ''), req.body ?? {}));
  });

  router.get('/voice', async (_req, res) => {
    res.json(await settings.voice());
  });

  router.post('/voice', async (req, res) => {
    await settings.updateVoice(req.body ?? {});
    res.json({ ok: true });
  });

  router.post('/voice/join-channels', async (req, res) => {
    sendAdminResult(res, await settings.addJoinChannel(req.body?.channelId));
  });

  router.delete('/voice/join-channels/:id', async (req, res) => {
    await settings.removeJoinChannel(String(req.params.id));
    res.json({ ok: true });
  });
});
