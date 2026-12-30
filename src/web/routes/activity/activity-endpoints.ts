import fs from 'fs';
import path from 'path';
import type { NextFunction, Request, Response, Router } from 'express';
import type { BotClient } from '../../../bot/client';
import type { ActivityUser } from '../../../features/activity/activity.types';
import { ActivityAuthService } from '../../../features/activity/services/activity-auth.service';
import { isActivityAdmin } from '../../../features/activity/services/activity-admin-access.runtime';
import type { ActivityMembers } from '../../../features/activity/services/activity-members';

export interface ActivityEndpointContext {
  client: BotClient;
}

export type ActivityEndpoints = (router: Router, context: ActivityEndpointContext) => void;

export const defineActivityEndpoints = (register: ActivityEndpoints): ActivityEndpoints => register;

export function activityUser(res: Response): ActivityUser {
  return res.locals.activityUser;
}

export async function requireActivityUser(req: Request, res: Response, next: NextFunction): Promise<void> {
  const token = req.headers.authorization?.replace(/^Bearer /, '');
  const user = token ? await ActivityAuthService.identify(token).catch(() => null) : null;
  if (!user) {
    res.status(401).json({ error: 'Session Discord invalide' });
    return;
  }
  res.locals.activityUser = user;
  next();
}

export function requireActivityMember(members: ActivityMembers) {
  return async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    const user: ActivityUser | undefined = res.locals.activityUser;
    if (!user) {
      res.status(401).json({ error: 'Session Discord invalide' });
      return;
    }
    if (!(await members.find(user.id).catch(() => null))) {
      res.status(403).json({ error: 'Réservé aux membres du serveur' });
      return;
    }
    next();
  };
}

export function requireActivityAdmin(client: BotClient) {
  return async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    res.set('Cache-Control', 'no-store');
    const user: ActivityUser | undefined = res.locals.activityUser;
    if (!user) {
      res.status(401).json({ error: 'Session Discord invalide' });
      return;
    }
    if (!(await isActivityAdmin(client, user.id).catch(() => false))) {
      res.status(403).json({ error: 'Accès réservé aux admins du serveur' });
      return;
    }
    next();
  };
}

const ENDPOINTS_FILE = /\.endpoints\.(ts|js)$/;

export function registerActivityEndpoints(router: Router, context: ActivityEndpointContext): void {
  const files = fs.readdirSync(__dirname).filter(file => ENDPOINTS_FILE.test(file)).sort();
  for (const file of files) (require(path.join(__dirname, file)).default as ActivityEndpoints)(router, context);
}
