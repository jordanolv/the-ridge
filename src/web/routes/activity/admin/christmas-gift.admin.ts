import { registerChristmasGiftRoutes } from '../../christmas-gift.route';
import { defineActivityAdminEndpoints } from './activity-admin-endpoints';

export default defineActivityAdminEndpoints((router, { services }) => registerChristmasGiftRoutes(router, '/christmas-gift', services.christmasGift));
