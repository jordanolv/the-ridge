import type { Request, Response, Router } from 'express';
import { discordGuildAccess } from '../../../features/activity/services/activity-rocket-league.runtime';
import type { KickoffFailureReason } from '../../../features/kickoff/kickoff.types';
import type { KickoffPlayerService } from '../../../features/kickoff/services/kickoff-player.service';
import { kickoffPlayers } from '../../../features/kickoff/services/kickoff.runtime';
import { isRocketLeagueEnabled } from '../../../shared/config/features';
import { activityUser, defineActivityEndpoints, requireActivityUser } from './activity-endpoints';
import { sendCompressedJson } from './compressed-json';

const FAILURE_STATUS: Record<KickoffFailureReason, number> = {
  'no-edition': 404,
  closed: 409,
  full: 409,
  'no-profile': 409,
  'invalid-profile': 400,
  'unknown-match': 404,
  'not-played': 409,
  hidden: 409,
};

const MATCH_ID = /^(?:[rsul]\d{1,2}m\d{1,2}|gf|gf-reset)$/;
const EDITION_ID = /^[a-f0-9]{24}$/i;

export interface KickoffEndpointDeps {
  service: () => KickoffPlayerService;
  isMember: (userId: string) => Promise<boolean>;
  enabled: () => boolean;
}

type Handler = (req: Request, res: Response, member: { id: string; displayName: string }) => Promise<void>;

export function registerKickoffEndpoints(router: Router, deps: KickoffEndpointDeps): void {
  const guarded = (handler: Handler) => [
    requireActivityUser,
    async (req: Request, res: Response) => {
      res.set('Cache-Control', 'private, no-store');
      if (!deps.enabled()) {
        res.status(404).json({ error: 'Module Rocket League désactivé.' });
        return;
      }
      const user = activityUser(res);
      if (!(await deps.isMember(user.id).catch(() => false))) {
        res.status(403).json({ error: 'Accès réservé aux membres du serveur.' });
        return;
      }
      await handler(req, res, { id: user.id, displayName: user.displayName });
    },
  ];

  const reply = <T>(res: Response, result: { ok: true; data: T } | { ok: false; reason: KickoffFailureReason; message: string }) => {
    if ('reason' in result) res.status(FAILURE_STATUS[result.reason]).json({ error: result.message, reason: result.reason });
    else res.json(result.data);
  };

  router.get('/api/activity/kickoff', ...guarded(async (_req, res, member) => {
    res.json(await deps.service().summary(member));
  }));

  router.get('/api/activity/kickoff/spotlight', ...guarded(async (_req, res, member) => {
    res.json({ spotlight: await deps.service().spotlight(member.id) });
  }));

  router.put('/api/activity/kickoff/profile', ...guarded(async (req, res, member) => {
    reply(res, await deps.service().saveProfile(member, req.body));
  }));

  router.post('/api/activity/kickoff/registration', ...guarded(async (req, res, member) => {
    const action = req.body?.action;
    if (action !== 'join' && action !== 'leave') {
      res.status(400).json({ error: 'Action invalide' });
      return;
    }
    reply(res, await deps.service().register(member, action));
  }));

  router.put('/api/activity/kickoff/spoiler', ...guarded(async (req, res, member) => {
    if (typeof req.body?.enabled !== 'boolean') {
      res.status(400).json({ error: 'Réglage invalide' });
      return;
    }
    await deps.service().setAntiSpoiler(member.id, req.body.enabled);
    res.json({ antiSpoiler: req.body.enabled });
  }));

  router.post('/api/activity/kickoff/reveal', ...guarded(async (req, res, member) => {
    const { matchId, all, finalOf, editionId } = req.body ?? {};
    if (editionId !== undefined && !(typeof editionId === 'string' && EDITION_ID.test(editionId))) {
      res.status(400).json({ error: 'Édition invalide' });
      return;
    }
    if (all === true) return reply(res, await deps.service().reveal(member.id, 'all', editionId));
    if (typeof matchId === 'string' && MATCH_ID.test(matchId)) return reply(res, await deps.service().reveal(member.id, { matchId }, editionId));
    if (typeof finalOf === 'string' && EDITION_ID.test(finalOf)) return reply(res, await deps.service().revealFinal(member.id, finalOf));
    res.status(400).json({ error: 'Match invalide' });
  }));

  router.get('/api/activity/kickoff/matches/:id', ...guarded(async (req, res, member) => {
    const id = String(req.params.id);
    const editionId = typeof req.query.edition === 'string' ? req.query.edition : undefined;
    if (!MATCH_ID.test(id) || (editionId !== undefined && !EDITION_ID.test(editionId))) {
      res.status(400).json({ error: 'Match invalide' });
      return;
    }
    const detail = await deps.service().matchDetail(member.id, id, editionId);
    if (detail.ok) await sendCompressedJson(req, res, detail.data);
    else reply(res, detail);
  }));
}

export default defineActivityEndpoints((router, { client }) => {
  const access = discordGuildAccess(client);
  registerKickoffEndpoints(router, {
    service: kickoffPlayers,
    isMember: userId => access.isGuildMember(userId),
    enabled: () => isRocketLeagueEnabled(),
  });
});
