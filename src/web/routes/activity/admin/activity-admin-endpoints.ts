import fs from 'fs';
import path from 'path';
import type { Router } from 'express';
import type { ActivityEndpointContext } from '../activity-endpoints';
import type { ActivityAdminServices } from './activity-admin-services';

export const ACTIVITY_ADMIN_PREFIX = '/api/activity/admin';

export interface ActivityAdminContext extends ActivityEndpointContext {
  services: ActivityAdminServices;
}

/** Les chemins sont relatifs à `/api/activity/admin` : le routeur reçu est déjà derrière `requireActivityAdmin`. */
export type ActivityAdminEndpoints = (router: Router, context: ActivityAdminContext) => void;

export const defineActivityAdminEndpoints = (register: ActivityAdminEndpoints): ActivityAdminEndpoints => register;

const ADMIN_ENDPOINTS_FILE = /\.admin\.(ts|js)$/;

export function registerActivityAdminEndpoints(router: Router, context: ActivityAdminContext): void {
  const files = fs.readdirSync(__dirname).filter(file => ADMIN_ENDPOINTS_FILE.test(file)).sort();
  for (const file of files) (require(path.join(__dirname, file)).default as ActivityAdminEndpoints)(router, context);
}
