import { Router, type NextFunction, type Request, type Response } from 'express';
import { defineActivityEndpoints, requireActivityAdmin, requireActivityUser } from './activity-endpoints';
import { ACTIVITY_ADMIN_PREFIX, registerActivityAdminEndpoints, type ActivityAdminContext } from './admin/activity-admin-endpoints';
import { activityAdminServices } from './admin/activity-admin-services';

const noStore = (_req: Request, res: Response, next: NextFunction) => {
  res.set('Cache-Control', 'no-store');
  next();
};

export function mountActivityAdmin(router: Router, context: ActivityAdminContext): void {
  const admin = Router();
  registerActivityAdminEndpoints(admin, context);
  router.use(ACTIVITY_ADMIN_PREFIX, noStore, requireActivityUser, requireActivityAdmin(context.client), admin);
}

export default defineActivityEndpoints((router, context) => mountActivityAdmin(router, { ...context, services: activityAdminServices(context.client) }));
