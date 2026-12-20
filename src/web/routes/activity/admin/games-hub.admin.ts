import { registerGamesHubRoutes } from '../../games-hub.route';
import { defineActivityAdminEndpoints } from './activity-admin-endpoints';

export default defineActivityAdminEndpoints((router, { services }) => registerGamesHubRoutes(router, '/games-hub', services.gamesHub));
