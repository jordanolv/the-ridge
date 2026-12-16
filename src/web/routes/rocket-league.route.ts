import { Router, Request, Response } from 'express';
import { requireAdmin } from '../auth';
import { rlServices } from '../../features/rocket-league/services/rl.runtime';
import { RlConfigRepository } from '../../features/rocket-league/repositories/rl-config.repository';
import { RlTournamentRepository } from '../../features/rocket-league/repositories/rl-tournament.repository';
import { DEFAULT_MODES, TEAM_SIZES } from '../../features/rocket-league/rocket-league.constants';
import { rlChannels } from '../../features/rocket-league/services/rl-discord.gateway';
import { DEFAULT_FORUM_POST_TITLE, RlChannelDirectory, RlChannelReport } from '../../features/rocket-league/services/rl-channels';
import { RlChannelUse } from '../../features/rocket-league/services/rl-channel.rules';

const UPCOMING_SHOWN = 20;

const SHOP_OUTCOMES: Record<string, string> = {
  'no-token': 'PRIME_API_TOKEN absent',
  'no-channel': 'Aucun salon de boutique configuré',
  empty: 'Boutique vide côté Prime',
  failed: 'Prime n\'a pas répondu, voir le journal',
};

const TEST_OUTCOMES: Record<string, string> = {
  'no-channel': 'Aucun salon des rappels configuré',
  'no-test': 'Aucune annonce de test : lance d\'abord « Tester l\'annonce »',
};

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

export default function rocketLeagueRoute(channels: RlChannelDirectory = rlChannels): Router {
  const router = Router();

  async function channelReport(channelId: string | null, use: RlChannelUse): Promise<RlChannelReport | null> {
    if (!channelId) return null;
    return channels.inspect(channelId, use).catch((error) => ({
      id: channelId, name: null, kind: 'missing' as const, parentId: null, archived: false, problem: errorMessage(error),
    }));
  }

  router.get('/api/admin/rocket-league', requireAdmin, async (_req: Request, res: Response): Promise<void> => {
    const nowS = Math.floor(Date.now() / 1000);
    const [config, upcoming, seenModes] = await Promise.all([
      RlConfigRepository.getOrCreate(),
      RlTournamentRepository.findUpcoming(nowS, UPCOMING_SHOWN),
      RlTournamentRepository.knownModes(),
    ]);
    const [reminders, shop] = await Promise.all([
      channelReport(config.channelId ?? null, 'reminders'),
      channelReport(config.shopChannelId ?? null, 'shop'),
    ]);
    res.json({
      tokenConfigured: rlServices().enabled,
      channels: { reminders, shop },
      lastSync: config.lastScheduleFetchAt
        ? {
          at: config.lastScheduleFetchAt.toISOString(),
          outcome: config.lastScheduleOutcome,
          error: config.lastScheduleError,
          estimatedAdded: config.lastEstimatedAdded,
        }
        : null,
      upcoming: upcoming.map((t) => ({
        id: t.id,
        title: t.title,
        mode: t.mode,
        teamSize: t.teamSize,
        startsAt: new Date(t.startTime * 1000).toISOString(),
        estimated: t.estimated,
        participants: t.participants.length,
        secondChanceParticipants: t.secondChanceTime === null ? null : t.secondChanceParticipants.length,
        announced: t.announcedAt !== null,
        reminded: t.remindedAt !== null,
      })),
      knownModes: [...new Set([...DEFAULT_MODES, ...seenModes])].sort((a, b) => a.localeCompare(b)),
      teamSizes: TEAM_SIZES,
    });
  });

  router.get('/api/admin/rocket-league/forums/:forumId/posts', requireAdmin, async (req: Request, res: Response): Promise<void> => {
    try {
      res.json(await channels.listForumPosts(String(req.params.forumId)));
    } catch (error) {
      res.status(502).json({ error: `Posts du forum illisibles : ${errorMessage(error)}` });
    }
  });

  router.post('/api/admin/rocket-league/forums/:forumId/posts', requireAdmin, async (req: Request, res: Response): Promise<void> => {
    const title = typeof req.body?.title === 'string' ? req.body.title : DEFAULT_FORUM_POST_TITLE;
    try {
      res.json(await channels.createForumPost(String(req.params.forumId), title));
    } catch (error) {
      res.status(502).json({ error: `Post impossible à créer : ${errorMessage(error)}` });
    }
  });

  router.post('/api/admin/rocket-league/shop/publish', requireAdmin, async (_req: Request, res: Response): Promise<void> => {
    const outcome = await rlServices().shop.publishNow();
    if (outcome === 'published') res.json({ ok: true });
    else res.status(outcome === 'failed' ? 502 : 400).json({ error: SHOP_OUTCOMES[outcome] ?? outcome });
  });

  router.post('/api/admin/rocket-league/test/announce', requireAdmin, async (_req: Request, res: Response): Promise<void> => {
    try {
      const result = await rlServices().tests.announce();
      if (result.outcome === 'posted') res.json({ ok: true, ...result });
      else res.status(400).json({ error: TEST_OUTCOMES[result.outcome] });
    } catch (error) {
      res.status(502).json({ error: `Annonce de test impossible : ${error instanceof Error ? error.message : String(error)}` });
    }
  });

  router.post('/api/admin/rocket-league/test/remind', requireAdmin, async (_req: Request, res: Response): Promise<void> => {
    try {
      const result = await rlServices().tests.remind();
      if (result.outcome === 'sent') res.json({ ok: true, reminders: result.reminders });
      else res.status(400).json({ error: TEST_OUTCOMES[result.outcome] });
    } catch (error) {
      res.status(502).json({ error: `Rappel de test impossible : ${error instanceof Error ? error.message : String(error)}` });
    }
  });

  return router;
}
