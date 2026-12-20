import { registerRocketLeagueRoutes } from '../../rocket-league.route';
import { defineActivityAdminEndpoints } from './activity-admin-endpoints';

export default defineActivityAdminEndpoints((router, { services }) => registerRocketLeagueRoutes(router, '/rocket-league', services.rocketLeague));
