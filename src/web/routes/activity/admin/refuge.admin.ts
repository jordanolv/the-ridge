import { registerRefugeRoutes } from '../../refuge.route';
import { defineActivityAdminEndpoints } from './activity-admin-endpoints';

export default defineActivityAdminEndpoints((router, { services }) => registerRefugeRoutes(router, '/refuge', services.refuge));
