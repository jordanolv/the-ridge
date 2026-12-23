import { defineActivityAdminEndpoints } from './activity-admin-endpoints';

export default defineActivityAdminEndpoints((router, { services: { guild } }) => {
  router.get('/guild/meta', (_req, res) => {
    const meta = guild.meta();
    if (meta) res.json(meta);
    else res.status(503).json({ error: 'Serveur Discord introuvable' });
  });

  router.post('/guild/channels', async (req, res) => {
    const created = await guild.createChannel(req.body ?? {});
    if (created.ok === true) res.json(created.channel);
    else res.status(created.status).json({ error: created.error });
  });
});
