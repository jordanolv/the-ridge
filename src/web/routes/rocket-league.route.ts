import { Router, Request, RequestHandler, Response } from 'express';
import { requireAdmin } from '../auth';
import { rlRankServices, rlServices } from '../../features/rocket-league/services/rl.runtime';
import type { RlServices } from '../../features/rocket-league/services/rl.services';
import type { RlRankServices } from '../../features/rocket-league/services/rl-ranks.services';
import { RlLinkRepository } from '../../features/rocket-league/repositories/rl-link.repository';
import { RlPodiumRepository } from '../../features/rocket-league/repositories/rl-podium.repository';
import { RANK_GROUPS } from '../../features/rocket-league/services/rank.rules';
import { RlConfigRepository } from '../../features/rocket-league/repositories/rl-config.repository';
import { RlTournamentRepository } from '../../features/rocket-league/repositories/rl-tournament.repository';
import { DEFAULT_MODES, SCHEDULE_SYNC_TIMES, TEAM_SIZES } from '../../features/rocket-league/rocket-league.constants';
import { nextScheduleSlot } from '../../features/rocket-league/services/sync-slots.rules';
import { rlChannels } from '../../features/rocket-league/services/rl-discord.gateway';
import { DEFAULT_FORUM_POST_TITLE, RlChannelDirectory, RlChannelReport } from '../../features/rocket-league/services/rl-channels';
import { RlChannelUse } from '../../features/rocket-league/services/rl-channel.rules';
import type { RocketLeagueOverview, RocketLeagueSettingsView } from '../admin/admin-sections.types';
import { loadRocketLeagueSettings, updateRocketLeagueSettings } from '../admin/rocket-league-settings';
import { isRocketLeagueEnabled } from '../../shared/config/features';

const UPCOMING_SHOWN = 20;

const SHOP_OUTCOMES: Record<string, string> = {
  'no-token': 'PRIME_API_TOKEN absent',
  'no-channel': 'Aucun salon de boutique configuré',
  empty: 'Boutique vide côté Prime',
  failed: 'Prime n\'a pas répondu, voir le journal',
};

const TEST_OUTCOMES: Record<string, string> = {
  'no-channel': 'Aucun salon des annonces configuré',
};

const PODIUM_TEST_OUTCOMES: Record<string, string> = {
  disabled: 'PRIME_API_TOKEN absent',
  'no-channel': 'Aucun salon du podium configuré',
};

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

export interface RocketLeagueRouteDeps {
  channels: Pick<RlChannelDirectory, 'listForumPosts' | 'createForumPost'>;
  overview: () => Promise<RocketLeagueOverview>;
  settings: {
    load: () => Promise<RocketLeagueSettingsView>;
    update: (body: Record<string, unknown>) => Promise<string | null>;
  };
  tournaments: () => { shop: Pick<RlServices['shop'], 'publishNow'>; tests: Pick<RlServices['tests'], 'announce'> };
  ranks: () => { enabled: boolean; podium: Pick<RlRankServices['podium'], 'postTest'>; ranks: Pick<RlRankServices['ranks'], 'syncRoles'> };
}

async function channelReport(channels: RlChannelDirectory, channelId: string | null, use: RlChannelUse): Promise<RlChannelReport | null> {
  if (!channelId) return null;
  return channels.inspect(channelId, use).catch((error) => ({
    id: channelId, name: null, kind: 'missing' as const, parentId: null, archived: false, problem: errorMessage(error),
  }));
}

export async function loadRocketLeagueOverview(channels: RlChannelDirectory): Promise<RocketLeagueOverview> {
  const nowS = Math.floor(Date.now() / 1000);
  const [config, upcoming, seenModes, links, lastPodium] = await Promise.all([
    RlConfigRepository.getOrCreate(),
    RlTournamentRepository.findUpcoming(nowS, UPCOMING_SHOWN),
    RlTournamentRepository.knownModes(),
    RlLinkRepository.findAll(),
    RlPodiumRepository.latest(),
  ]);
  const [reminders, shop, podium] = await Promise.all([
    channelReport(channels, config.channelId ?? null, 'reminders'),
    channelReport(channels, config.shopChannelId ?? null, 'shop'),
    channelReport(channels, config.podiumChannelId ?? null, 'podium'),
  ]);
  return {
    tokenConfigured: rlServices().enabled,
    channels: { reminders, shop, podium },
    ranks: {
      linked: links.length,
      groups: RANK_GROUPS.map((g) => ({ id: g.id, label: g.label, color: g.color })),
      roles: {
        syncedAt: config.rankRolesSyncedAt?.toISOString() ?? null,
        changed: config.rankRolesChanged ?? 0,
        problem: config.rankRolesProblem ?? null,
      },
      lastPodium: lastPodium
        ? {
          week: lastPodium.week,
          participants: lastPodium.participants,
          postedAt: lastPodium.postedAt ? new Date(lastPodium.postedAt * 1000).toISOString() : null,
          postAttempts: lastPodium.postAttempts,
        }
        : null,
    },
    lastSync: config.lastScheduleFetchAt
      ? {
        at: config.lastScheduleFetchAt.toISOString(),
        outcome: config.lastScheduleOutcome,
        error: config.lastScheduleError,
        estimatedAdded: config.lastEstimatedAdded,
      }
      : null,
    syncTimes: SCHEDULE_SYNC_TIMES,
    nextSync: nextScheduleSlot(new Date(nowS * 1000)).toISOString(),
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
    })),
    knownModes: [...new Set([...DEFAULT_MODES, ...seenModes])].sort((a, b) => a.localeCompare(b)),
    teamSizes: TEAM_SIZES,
  };
}

export function rocketLeagueRouteDeps(channels: RlChannelDirectory = rlChannels): RocketLeagueRouteDeps {
  return {
    channels,
    overview: () => loadRocketLeagueOverview(channels),
    settings: { load: loadRocketLeagueSettings, update: body => updateRocketLeagueSettings(channels, body) },
    tournaments: rlServices,
    ranks: rlRankServices,
  };
}

const requireRocketLeagueEnabled: RequestHandler = (_req, res, next) => {
  if (!isRocketLeagueEnabled()) {
    res.status(404).json({ error: 'Module Rocket League désactivé.' });
    return;
  }
  next();
};

export function registerRocketLeagueRoutes(router: Router, base: string, deps: RocketLeagueRouteDeps, ...guards: RequestHandler[]): void {
  const middleware: RequestHandler[] = [...guards, requireRocketLeagueEnabled];

  router.get(base, ...middleware, async (_req: Request, res: Response): Promise<void> => {
    res.json(await deps.overview());
  });

  router.get(`${base}/settings`, ...middleware, async (_req: Request, res: Response): Promise<void> => {
    res.json(await deps.settings.load());
  });

  router.put(`${base}/settings`, ...middleware, async (req: Request, res: Response): Promise<void> => {
    const problem = await deps.settings.update(req.body ?? {});
    if (problem) { res.status(400).json({ error: problem }); return; }
    res.json(await deps.settings.load());
  });

  router.get(`${base}/forums/:forumId/posts`, ...middleware, async (req: Request, res: Response): Promise<void> => {
    try {
      res.json(await deps.channels.listForumPosts(String(req.params.forumId)));
    } catch (error) {
      res.status(502).json({ error: `Posts du forum illisibles : ${errorMessage(error)}` });
    }
  });

  router.post(`${base}/forums/:forumId/posts`, ...middleware, async (req: Request, res: Response): Promise<void> => {
    const title = typeof req.body?.title === 'string' ? req.body.title : DEFAULT_FORUM_POST_TITLE;
    try {
      res.json(await deps.channels.createForumPost(String(req.params.forumId), title));
    } catch (error) {
      res.status(502).json({ error: `Post impossible à créer : ${errorMessage(error)}` });
    }
  });

  router.post(`${base}/shop/publish`, ...middleware, async (_req: Request, res: Response): Promise<void> => {
    const outcome = await deps.tournaments().shop.publishNow();
    if (outcome === 'published') res.json({ ok: true });
    else res.status(outcome === 'failed' ? 502 : 400).json({ error: SHOP_OUTCOMES[outcome] ?? outcome });
  });

  router.post(`${base}/test/announce`, ...middleware, async (_req: Request, res: Response): Promise<void> => {
    try {
      const result = await deps.tournaments().tests.announce();
      if (result.outcome === 'posted') res.json({ ok: true, ...result });
      else res.status(400).json({ error: TEST_OUTCOMES[result.outcome] });
    } catch (error) {
      res.status(502).json({ error: `Annonce de test impossible : ${errorMessage(error)}` });
    }
  });

  router.post(`${base}/podium/test`, ...middleware, async (_req: Request, res: Response): Promise<void> => {
    const result = await deps.ranks().podium.postTest();
    if (result.outcome === 'posted') res.json({ ok: true, participants: result.participants });
    else if (result.outcome === 'failed') res.status(502).json({ error: `Podium de test impossible : ${result.error}` });
    else res.status(400).json({ error: PODIUM_TEST_OUTCOMES[result.outcome] });
  });

  router.post(`${base}/ranks/sync-roles`, ...middleware, async (_req: Request, res: Response): Promise<void> => {
    const ranks = deps.ranks();
    if (!ranks.enabled) { res.status(400).json({ error: 'PRIME_API_TOKEN absent' }); return; }
    const status = await ranks.ranks.syncRoles();
    res.json({ ok: true, changed: status.changed, problem: status.problem });
  });
}

export default function rocketLeagueRoute(deps: RocketLeagueRouteDeps = rocketLeagueRouteDeps()): Router {
  const router = Router();
  registerRocketLeagueRoutes(router, '/api/admin/rocket-league', deps, requireAdmin);
  return router;
}
