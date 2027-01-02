import type { NextFunction, Request, Response } from 'express';
import type { BotClient } from '../../../bot/client';
import type { ActivityMembers } from '../../../features/activity/services/activity-members';
import { guildMembers } from '../../../features/activity/services/activity-members.runtime';
import { AscensionService, type AscensionPlayer } from '../../../features/ascension/services/ascension.service';
import { activityUser, defineActivityEndpoints, requireActivityUser } from './activity-endpoints';

const player = (res: Response): AscensionPlayer => res.locals.ascensionPlayer;

export const requireGuildMember = (members: ActivityMembers) => async (_req: Request, res: Response, next: NextFunction) => {
  res.set('Cache-Control', 'no-store');
  const member = await members.find(activityUser(res).id).catch(() => null);
  if (!member) {
    res.status(403).json({ error: 'Réservé aux membres du serveur' });
    return;
  }
  res.locals.ascensionPlayer = { id: member.id, displayName: member.displayName } satisfies AscensionPlayer;
  next();
};

export const ascensionEndpoints = (membersFor: (client: BotClient) => ActivityMembers) =>
  defineActivityEndpoints((router, { client }) => {
    const guard = [requireActivityUser, requireGuildMember(membersFor(client))];

    router.get('/api/activity/ascension/menu', ...guard, async (_req, res) => {
      res.json(await AscensionService.menu(player(res)));
    });
    router.post('/api/activity/ascension/character', ...guard, async (req, res) => {
      const result = await AscensionService.setCharacter(player(res), req.body?.characterId);
      if (result === 'locked') {
        res.status(403).json({ error: 'Ce personnage n’est pas débloqué.' });
        return;
      }
      if (result === 'unknown') {
        res.status(400).json({ error: 'Personnage inconnu' });
        return;
      }
      res.json({ ok: true });
    });
    router.post('/api/activity/ascension/start', ...guard, (req, res) => {
      const run = AscensionService.start(player(res), req.body?.courseId);
      if (!run) {
        res.status(400).json({ error: 'Montagne inconnue' });
        return;
      }
      res.json(run);
    });

    router.post('/api/activity/ascension/finish', ...guard, async (req, res) => {
      const { runId, inputs } = req.body ?? {};
      res.json(await AscensionService.finish(player(res), runId, inputs));
    });

    router.get('/api/activity/ascension/leaderboard', ...guard, async (req, res) => {
      const board = await AscensionService.leaderboard(player(res).id, req.query.course);
      if (!board) {
        res.status(400).json({ error: 'Montagne inconnue' });
        return;
      }
      res.json(board);
    });
  });

export default ascensionEndpoints(guildMembers);
