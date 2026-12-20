import type { ActivityAdminOverview } from '../../../../features/activity/admin.types';
import { loadBotHealth } from '../../../admin/health';
import { loadDashboardOverview } from '../../../admin/overview';
import { defineActivityAdminEndpoints } from './activity-admin-endpoints';

export default defineActivityAdminEndpoints((router, { client }) => {
  router.get('/overview', async (_req, res) => {
    const [overview, health] = await Promise.all([loadDashboardOverview(client), loadBotHealth(client)]);
    const body: ActivityAdminOverview = { ...overview, health };
    res.json(body);
  });
});
