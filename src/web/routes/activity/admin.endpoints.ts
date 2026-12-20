import { Router, type NextFunction, type Request, type Response } from 'express';
import { defineActivityEndpoints, requireActivityAdmin, requireActivityUser } from './activity-endpoints';
import { ACTIVITY_ADMIN_PREFIX, registerActivityAdminEndpoints } from './admin/activity-admin-endpoints';

const noStore = (_req: Request, res: Response, next: NextFunction) => {
  res.set('Cache-Control', 'no-store');
  next();
};

export default defineActivityEndpoints((router, context) => {
  const admin = Router();
  registerActivityAdminEndpoints(admin, context);
  router.use(ACTIVITY_ADMIN_PREFIX, noStore, requireActivityUser, requireActivityAdmin(context.client), admin);
});
