import type { Router } from 'express';
import type { KickoffAdminService } from '../../../../features/kickoff/services/kickoff-admin.service';
import { KickoffEditionConflictError } from '../../../../features/kickoff/services/kickoff-lifecycle.service';
import { kickoffAdmin } from '../../../../features/kickoff/services/kickoff.runtime';
import { defineActivityAdminEndpoints } from './activity-admin-endpoints';

export function registerKickoffAdminRoutes(router: Router, base: string, service: () => KickoffAdminService): void {
  router.get(base, async (_req, res) => {
    res.json(await service().view());
  });

  router.put(`${base}/settings`, async (req, res) => {
    const settings = await service().saveSettings(req.body);
    if (!settings) {
      res.status(400).json({ error: 'Réglages invalides.' });
      return;
    }
    res.json(settings);
  });

  router.post(`${base}/launch`, async (req, res) => {
    try {
      const result = await service().launch(req.body);
      if ('error' in result) {
        res.status(400).json({ error: result.error });
        return;
      }
      res.json(result.edition);
    } catch (error) {
      if (!(error instanceof KickoffEditionConflictError)) throw error;
      res.status(409).json({ error: error.message });
    }
  });

  router.post(`${base}/force`, async (_req, res) => {
    res.json({ step: await service().forceNext() });
  });

  router.post(`${base}/cancel`, async (_req, res) => {
    try {
      res.json({ cancelled: await service().cancel() });
    } catch (error) {
      if (!(error instanceof KickoffEditionConflictError)) throw error;
      res.status(409).json({ error: error.message });
    }
  });
}

export default defineActivityAdminEndpoints((router, { client }) => registerKickoffAdminRoutes(router, '/kickoff', () => kickoffAdmin(client)));
