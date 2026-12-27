import type { Request, Response, Router } from 'express';
import { discordGuildAccess } from '../../../features/activity/services/activity-rocket-league.runtime';
import type { ArenaFailureReason } from '../../../features/arena/arena.types';
import { LEGACY_DISCIPLINE } from '../../../features/arena/legacy';
import type { AnyDiscipline } from '../../../features/arena/discipline';
import type { ArenaPlayerService } from '../../../features/arena/services/arena-player.service';
import { arenaDiscipline, arenaPlayers } from '../../../features/arena/services/arena.runtime';
import { activityUser, defineActivityEndpoints, requireActivityUser } from './activity-endpoints';
import { sendCompressedJson } from './compressed-json';

const FAILURE_STATUS: Record<ArenaFailureReason, number> = {
  'no-edition': 404,
  closed: 409,
  full: 409,
  'no-profile': 409,
  'invalid-profile': 400,
  'unknown-match': 404,
  'not-played': 409,
  hidden: 409,
};

export const ARENA_MATCH_ID = /^(?:s\d{1,2}m\d{1,2}|lg\d{1,2}m\d{1,2}|g\d{1,2}r\d{1,2}m\d{1,2}|[rul]\d{1,2}m\d{1,2}|gf|gf-reset)$/;
const EDITION_ID = /^[a-f0-9]{24}$/i;

export interface ArenaEndpointDeps {
  discipline: (id: string) => AnyDiscipline | null;
  service: (discipline: AnyDiscipline) => ArenaPlayerService;
  isMember: (userId: string) => Promise<boolean>;
}

type Handler = (req: Request, res: Response, member: { id: string; displayName: string }, service: ArenaPlayerService) => Promise<void>;

const PREFIXES = ['/api/activity/arena/:discipline', '/api/activity/kickoff'];

export function registerArenaEndpoints(router: Router, deps: ArenaEndpointDeps): void {
  const guarded = (handler: Handler) => [
    requireActivityUser,
    async (req: Request, res: Response) => {
      res.set('Cache-Control', 'private, no-store');
      const discipline = deps.discipline(String(req.params.discipline ?? LEGACY_DISCIPLINE));
      if (!discipline || !discipline.enabled()) {
        res.status(404).json({ error: 'Discipline indisponible.' });
        return;
      }
      const user = activityUser(res);
      if (!(await deps.isMember(user.id).catch(() => false))) {
        res.status(403).json({ error: 'Accès réservé aux membres du serveur.' });
        return;
      }
      await handler(req, res, { id: user.id, displayName: user.displayName }, deps.service(discipline));
    },
  ];

  const route = (method: 'get' | 'put' | 'post', suffix: string, handler: Handler) => {
    for (const prefix of PREFIXES) router[method](`${prefix}${suffix}`, ...guarded(handler));
  };

  const reply = <T>(res: Response, result: { ok: true; data: T } | { ok: false; reason: ArenaFailureReason; message: string }) => {
    if ('reason' in result) res.status(FAILURE_STATUS[result.reason]).json({ error: result.message, reason: result.reason });
    else res.json(result.data);
  };

  route('get', '', async (_req, res, member, service) => {
    res.json(await service.summary(member));
  });

  route('get', '/spotlight', async (_req, res, member, service) => {
    res.json({ spotlight: await service.spotlight(member.id) });
  });

  route('put', '/profile', async (req, res, member, service) => {
    reply(res, await service.saveProfile(member, req.body));
  });

  route('post', '/registration', async (req, res, member, service) => {
    const action = req.body?.action;
    if (action !== 'join' && action !== 'leave') {
      res.status(400).json({ error: 'Action invalide' });
      return;
    }
    reply(res, await service.register(member, action));
  });

  route('put', '/spoiler', async (req, res, member, service) => {
    if (typeof req.body?.enabled !== 'boolean') {
      res.status(400).json({ error: 'Réglage invalide' });
      return;
    }
    await service.setAntiSpoiler(member.id, req.body.enabled);
    res.json({ antiSpoiler: req.body.enabled });
  });

  const validEdition = (editionId: unknown, res: Response) => {
    if (editionId === undefined || (typeof editionId === 'string' && EDITION_ID.test(editionId))) return true;
    res.status(400).json({ error: 'Édition invalide' });
    return false;
  };

  route('post', '/reveal', async (req, res, member, service) => {
    const { matchId, all, finalOf, editionId } = req.body ?? {};
    if (!validEdition(editionId, res)) return;
    if (all === true) return reply(res, await service.reveal(member.id, 'all', editionId));
    if (typeof matchId === 'string' && ARENA_MATCH_ID.test(matchId)) return reply(res, await service.reveal(member.id, { matchId }, editionId));
    if (typeof finalOf === 'string' && EDITION_ID.test(finalOf)) return reply(res, await service.revealFinal(member.id, finalOf));
    res.status(400).json({ error: 'Match invalide' });
  });

  route('post', '/conceal', async (req, res, member, service) => {
    const { editionId } = req.body ?? {};
    if (!validEdition(editionId, res)) return;
    reply(res, await service.conceal(member.id, editionId));
  });

  route('get', '/matches/:id', async (req, res, member, service) => {
    const id = String(req.params.id);
    const editionId = typeof req.query.edition === 'string' ? req.query.edition : undefined;
    if (!ARENA_MATCH_ID.test(id) || (editionId !== undefined && !EDITION_ID.test(editionId))) {
      res.status(400).json({ error: 'Match invalide' });
      return;
    }
    const detail = await service.matchDetail(member.id, id, editionId);
    if ('reason' in detail) reply(res, detail);
    else await sendCompressedJson(req, res, detail.data);
  });
}

export default defineActivityEndpoints((router, { client }) => {
  const access = discordGuildAccess(client);
  registerArenaEndpoints(router, {
    discipline: arenaDiscipline,
    service: arenaPlayers,
    isMember: userId => access.isGuildMember(userId),
  });
});
