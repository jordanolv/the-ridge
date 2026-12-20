import { defineActivityAdminEndpoints } from './activity-admin-endpoints';

export default defineActivityAdminEndpoints((router, { services: { members } }) => {
  router.get('/users', async (req, res) => {
    res.json(await members.users(req.query.sort, req.query.limit));
  });

  router.get('/economy', async (req, res) => {
    res.json(await members.economy(req.query.days));
  });

  router.get('/payroll', async (_req, res) => {
    res.json(await members.payroll());
  });

  router.post('/payroll', async (req, res) => {
    await members.updatePayroll(req.body ?? {});
    res.json({ ok: true });
  });

  router.get('/payroll/preview', async (req, res) => {
    res.json(await members.previewPayroll(req.query));
  });

  router.get('/activity-roles', async (_req, res) => {
    res.json(await members.activityRoles());
  });

  router.post('/activity-roles', async (req, res) => {
    await members.updateActivityRoles(req.body ?? {});
    res.json({ ok: true });
  });

  router.post('/activity-roles/run', async (_req, res) => {
    await members.runWeeklyRotation();
    res.json({ ok: true });
  });
});
