import { queryDashboardLogs } from '../../../admin/logs';
import { defineActivityAdminEndpoints } from './activity-admin-endpoints';

const ACTIVITY_LOG_PAGE = 50;

export default defineActivityAdminEndpoints((router, { client }) => {
  router.get('/logs', async (req, res) => {
    res.json(await queryDashboardLogs(client, req.query, ACTIVITY_LOG_PAGE));
  });
});
