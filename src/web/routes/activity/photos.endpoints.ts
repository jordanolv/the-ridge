import express, { type NextFunction, type Request, type Response } from 'express';
import type { BotClient } from '../../../bot/client';
import type { ActivityMembers } from '../../../features/activity/services/activity-members';
import { guildMembers } from '../../../features/activity/services/activity-members.runtime';
import { MEMBER_PHOTO_MAX_BYTES, type MemberPhotosResult } from '../../../features/member-photos/member-photos.types';
import { createMemberPhotosService } from '../../../features/member-photos/services/member-photos.runtime';
import type { MemberPhotosService } from '../../../features/member-photos/services/member-photos.service';
import { activityUser, defineActivityEndpoints, requireActivityUser } from './activity-endpoints';

const BASE = '/api/activity/photos';

const raw = express.raw({ type: () => true, limit: MEMBER_PHOTO_MAX_BYTES + 64 * 1024 });

/** Le type est vérifié ensuite dans les octets, jamais dans l'en-tête ou le nom du fichier. */
function readPhoto(req: Request, res: Response, next: NextFunction): void {
  raw(req, res, error => {
    if (!error) return next();
    const tooLarge = (error as { status?: number }).status === 413;
    res.status(tooLarge ? 413 : 400).json({ error: tooLarge ? 'Photo trop lourde : 10 Mo au maximum' : 'Fichier illisible' });
  });
}

const requireMember = (members: ActivityMembers) => async (_req: Request, res: Response, next: NextFunction) => {
  res.set('Cache-Control', 'no-store');
  if (!(await members.find(activityUser(res).id).catch(() => null))) {
    res.status(403).json({ error: 'Réservé aux membres du serveur' });
    return;
  }
  next();
};

function send<T>(res: Response, result: MemberPhotosResult<T>): void {
  if (result.ok === true) res.json(result.data);
  else res.status(result.status).json({ error: result.error });
}

/** Une photo ne sort que vers son auteur ou la personne qui valide : jamais de cache, jamais exécutée par le navigateur. */
function sendPhoto(res: Response, photo: Buffer | null): void {
  if (!photo) {
    res.status(404).json({ error: 'Photo introuvable' });
    return;
  }
  res
    .set({ 'Content-Security-Policy': "default-src 'none'; sandbox", 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'inline' })
    .type('image/jpeg')
    .send(photo);
}

const userParam = (req: Request) => String(req.params.userId);

export const photosEndpoints = (serviceFor: (client: BotClient) => MemberPhotosService, membersFor: (client: BotClient) => ActivityMembers) =>
  defineActivityEndpoints((router, { client }) => {
    const photos = serviceFor(client);
    const guard = [requireActivityUser, requireMember(membersFor(client))];
    const me = (res: Response) => activityUser(res).id;

    router.get(`${BASE}/review`, ...guard, async (_req, res) => send(res, await photos.reviewList(me(res))));
    router.get(`${BASE}/review/:userId`, ...guard, async (req, res) => send(res, await photos.reviewDetail(me(res), userParam(req))));
    router.get(`${BASE}/review/:userId/files/:slot`, ...guard, async (req, res) => {
      if (!photos.isReviewer(me(res))) {
        res.status(403).json({ error: 'Réservé à la personne chargée de la validation' });
        return;
      }
      sendPhoto(res, await photos.reviewFile(me(res), userParam(req), req.params.slot, req.query.v));
    });
    router.post(`${BASE}/review/:userId/decision`, ...guard, async (req, res) => send(res, await photos.decide(me(res), userParam(req), req.body)));

    router.get(BASE, ...guard, async (_req, res) => {
      res.json(await photos.view(me(res)));
    });
    router.put(`${BASE}/:slot`, ...guard, readPhoto, async (req, res) => {
      send(res, await photos.upload(me(res), req.params.slot, Buffer.isBuffer(req.body) ? req.body : null));
    });
    router.get(`${BASE}/:slot/file`, ...guard, async (req, res) => sendPhoto(res, await photos.ownFile(me(res), req.params.slot)));
    router.delete(BASE, ...guard, async (_req, res) => send(res, await photos.removeAll(me(res))));
  });

export default photosEndpoints(
  client => {
    const members = guildMembers(client);
    return createMemberPhotosService({ displayName: async userId => (await members.find(userId))?.displayName ?? null });
  },
  guildMembers,
);
