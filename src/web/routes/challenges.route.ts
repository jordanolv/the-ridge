import { Router, Request, RequestHandler, Response } from 'express';
import { requireAdmin } from '../auth';
import { BotClient } from '../../bot/client';
import { challengeServices } from '../../features/challenges/services/challenge.runtime';
import type { ChallengeServices } from '../../features/challenges/services/challenge.services';
import type { AdminResult } from '../../features/challenges/services/challenge-admin.service';

function send<T>(res: Response, result: AdminResult<T>): void {
  if (result.ok === true) res.json(result.value);
  else res.status(result.status).json({ error: result.error });
}

export function displayName(client: BotClient, userId: string): string {
  const guild = client.guilds.cache.get(process.env.GUILD_ID ?? '');
  return guild?.members.cache.get(userId)?.displayName ?? client.users.cache.get(userId)?.username ?? userId;
}

function channelName(client: BotClient, channelId: string | null): string | null {
  if (!channelId) return null;
  const channel = client.channels.cache.get(channelId);
  return channel && 'name' in channel && channel.name ? `#${channel.name}` : channelId;
}

const param = (req: Request, key: string) => String(req.params[key]);

export function registerChallengeRoutes(router: Router, base: string, client: BotClient, services: () => ChallengeServices, ...guards: RequestHandler[]): void {
  const admin = () => services().admin;

  router.get(base, ...guards, async (_req: Request, res: Response): Promise<void> => {
    const challenges = await admin().list();
    res.json({
      defaults: admin().defaults(),
      challenges: challenges.map(c => ({
        id: c.id,
        title: c.title,
        status: c.status,
        unit: c.unit,
        finalTarget: c.finalTarget,
        state: c.state,
        contributions: c.contributions.length,
        channel: channelName(client, c.discord.channelId),
        lastError: c.discord.lastError,
        createdAt: c.createdAt,
      })),
    });
  });

  router.get(`${base}/:id`, ...guards, async (req: Request, res: Response): Promise<void> => {
    const details = await admin().details(param(req, 'id'));
    if (!details) { res.status(404).json({ error: 'Défi introuvable' }); return; }
    const guildId = process.env.GUILD_ID ?? '@me';
    const link = (threadId: string, messageId: string) => `https://discord.com/channels/${guildId}/${threadId}/${messageId}`;
    const proof = (p: (typeof details.queue)[number]) => ({
      ...p,
      userName: displayName(client, p.userId),
      reviewerName: p.reviewerId ? displayName(client, p.reviewerId) : null,
      link: link(p.threadId, p.messageId),
    });
    res.json({
      ...details,
      challenge: { ...details.challenge, channel: channelName(client, details.challenge.discord.channelId) },
      threadLink: details.challenge.discord.threadId
        ? `https://discord.com/channels/${guildId}/${details.challenge.discord.threadId}`
        : null,
      queue: details.queue.map(proof),
      recentProofs: details.recentProofs.map(proof),
      members: details.members.map(m => ({ ...m, name: displayName(client, m.userId) })),
      rewardsToCheck: details.rewardsToCheck.map(c => ({ ...c, name: displayName(client, c.userId) })),
      rewardsFailed: details.rewardsFailed.map(c => ({ ...c, name: displayName(client, c.userId) })),
    });
  });

  router.post(`${base}/preview`, ...guards, (req: Request, res: Response): void => {
    send(res, admin().preview(req.body ?? {}));
  });

  router.post(base, ...guards, async (req: Request, res: Response): Promise<void> => {
    send(res, await admin().create(req.body ?? {}));
  });

  router.put(`${base}/:id`, ...guards, async (req: Request, res: Response): Promise<void> => {
    send(res, await admin().update(param(req, 'id'), req.body ?? {}));
  });

  router.post(`${base}/:id/changes`, ...guards, async (req: Request, res: Response): Promise<void> => {
    send(res, await admin().previewUpdate(param(req, 'id'), req.body ?? {}));
  });

  router.delete(`${base}/:id`, ...guards, async (req: Request, res: Response): Promise<void> => {
    send(res, await admin().remove(param(req, 'id')));
  });

  router.post(`${base}/:id/publish`, ...guards, async (req: Request, res: Response): Promise<void> => {
    send(res, await admin().publish(param(req, 'id')));
  });

  router.post(`${base}/:id/close`, ...guards, async (req: Request, res: Response): Promise<void> => {
    send(res, await admin().close(param(req, 'id')));
  });

  router.post(`${base}/:id/resync`, ...guards, async (req: Request, res: Response): Promise<void> => {
    send(res, await admin().resync(param(req, 'id')));
  });

  router.post(`${base}/:id/rewards/:payoutId/resolve`, ...guards, async (req: Request, res: Response): Promise<void> => {
    send(res, await admin().resolveReward(param(req, 'id'), param(req, 'payoutId'), req.body?.paid === true));
  });
}

export default function challengesRoute(client: BotClient, services: () => ChallengeServices = challengeServices): Router {
  const router = Router();
  registerChallengeRoutes(router, '/api/admin/challenges', client, services, requireAdmin);
  return router;
}
