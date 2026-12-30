import { Router, Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { createHash, timingSafeEqual } from 'crypto';
import { requireAdmin, getSecret, TOKEN_TTL } from '../auth';
import { LogService } from '../../shared/logs/logs.service';
import { BotClient } from '../../bot/client';
import { sendAdminResult } from '../admin/admin-result';
import { clientAddress, LoginThrottle } from '../middleware/login-throttle';
import {
  closePersonalityTest,
  createChatGamingGame,
  createPartyEvent,
  deleteChatGamingGame,
  deletePartyEvent,
  endPartyEvent,
  launchPersonalityTest,
  loadChatGamingAdmin,
  loadPartyAdmin,
  loadPersonalityTestAdmin,
  startPartyEvent,
  updateChatGamingGame,
  updatePartyEventImage,
} from '../admin/community';
import {
  loadArcadeState,
  loadGameForum,
  loadQuizState,
  previewWeeklyRecap,
  regenerateArcadeSchedule,
  repostQuiz,
  resolveEnigme,
  revealQuiz,
  setupGameForum,
  spawnAvalanche,
  spawnBingo,
  spawnEnigme,
  spawnJustePrix,
  toggleAllArcade,
  toggleArcadeGame,
} from '../admin/games';
import { createGuildChannel, loadGuildMeta } from '../admin/guild-meta';
import {
  loadActivityRoles,
  loadAdminUsers,
  loadPayrollConfig,
  previewPayroll,
  runWeeklyRotation,
  updateActivityRoles,
  updatePayrollConfig,
} from '../admin/members';
import { loadDashboardOverview } from '../admin/overview';
import {
  forcePeakHuntersSpawn,
  givePeakHuntersExpeditions,
  loadPeakHuntersState,
  togglePeakHunters,
} from '../admin/peak-hunters';
import {
  addVoiceJoinChannel,
  loadFeaturesConfig,
  loadVoiceAdmin,
  removeVoiceJoinChannel,
  updateFeatureConfig,
  updateVoiceAdmin,
} from '../admin/settings';

function sha256(input: string): Buffer {
  return createHash('sha256').update(input).digest();
}

const sendResult = sendAdminResult;
const loginThrottle = new LoginThrottle({ maxFailures: 10, windowMs: 15 * 60_000 });

export default function adminRoute(client: BotClient): Router {
  const router = Router();

  router.use((req: Request, res: Response, next: NextFunction): void => {
    if (req.method === 'GET' || req.path === '/api/admin/login') { next(); return; }
    res.on('finish', () => {
      if (res.statusCode >= 400) return;
      const body = JSON.stringify(req.body ?? {});
      LogService.record({
        level: 'info',
        kind: 'dashboard',
        feature: 'dashboard',
        title: `${req.method} ${req.path}`,
        message: `Dashboard : \`${req.method} ${req.path}\`${body === '{}' ? '' : ` ${body.slice(0, 500)}`}`,
      }).catch(() => {});
    });
    next();
  });

  router.post('/api/admin/login', (req: Request, res: Response): void => {
    const expected = process.env.ADMIN_PASSWORD;
    if (!expected) { res.status(503).json({ error: 'ADMIN_PASSWORD non configuré' }); return; }

    const address = clientAddress(req);
    const wait = loginThrottle.retryAfter(address);
    if (wait > 0) {
      res.status(429).set('Retry-After', String(wait)).json({ error: `Trop d’essais, réessaie dans ${Math.ceil(wait / 60)} min` });
      return;
    }

    const given = String(req.body?.password ?? '');
    if (!timingSafeEqual(sha256(given), sha256(expected))) {
      loginThrottle.fail(address);
      res.status(401).json({ error: 'Mot de passe incorrect' });
      return;
    }

    loginThrottle.succeed(address);
    const token = jwt.sign({ admin: true }, getSecret(), { expiresIn: TOKEN_TTL });
    res.json({ token });
  });

  router.get('/api/admin/overview', requireAdmin, async (_req: Request, res: Response): Promise<void> => {
    res.json(await loadDashboardOverview(client));
  });

  router.get('/api/admin/users', requireAdmin, async (req: Request, res: Response): Promise<void> => {
    res.json(await loadAdminUsers(req.query.sort, req.query.limit));
  });

  router.get('/api/admin/quiz', requireAdmin, async (_req: Request, res: Response): Promise<void> => {
    res.json(await loadQuizState());
  });

  router.post('/api/admin/quiz/repost', requireAdmin, async (_req: Request, res: Response): Promise<void> => {
    sendResult(res, await repostQuiz(client));
  });

  router.post('/api/admin/quiz/reveal', requireAdmin, async (_req: Request, res: Response): Promise<void> => {
    await revealQuiz(client);
    res.json({ ok: true });
  });

  router.post('/api/admin/channels', requireAdmin, async (req: Request, res: Response): Promise<void> => {
    const created = await createGuildChannel(client, req.body ?? {});
    if (created.ok === true) res.json(created.channel);
    else res.status(created.status).json({ error: created.error });
  });

  router.get('/api/admin/arcade', requireAdmin, async (_req: Request, res: Response): Promise<void> => {
    res.json(await loadArcadeState());
  });

  router.post('/api/admin/arcade/schedule/generate', requireAdmin, async (_req: Request, res: Response): Promise<void> => {
    await regenerateArcadeSchedule(client);
    res.json({ ok: true });
  });

  router.post('/api/admin/arcade/recap/preview', requireAdmin, async (_req: Request, res: Response): Promise<void> => {
    await previewWeeklyRecap(client);
    res.json({ ok: true });
  });

  router.post('/api/admin/arcade/bingo/spawn', requireAdmin, async (_req: Request, res: Response): Promise<void> => {
    sendResult(res, await spawnBingo(client));
  });

  router.post('/api/admin/arcade/juste-prix/spawn', requireAdmin, async (_req: Request, res: Response): Promise<void> => {
    sendResult(res, await spawnJustePrix(client));
  });

  router.post('/api/admin/arcade/avalanche/spawn', requireAdmin, async (_req: Request, res: Response): Promise<void> => {
    sendResult(res, await spawnAvalanche(client));
  });

  router.post('/api/admin/arcade/enigme/spawn', requireAdmin, async (_req: Request, res: Response): Promise<void> => {
    sendResult(res, await spawnEnigme(client));
  });

  router.post('/api/admin/arcade/enigme/resolve', requireAdmin, async (_req: Request, res: Response): Promise<void> => {
    sendResult(res, await resolveEnigme(client));
  });

  router.post('/api/admin/arcade/toggle-all', requireAdmin, async (req: Request, res: Response): Promise<void> => {
    res.json(await toggleAllArcade(Boolean(req.body?.enabled)));
  });

  router.post('/api/admin/arcade/toggle', requireAdmin, async (req: Request, res: Response): Promise<void> => {
    sendResult(res, await toggleArcadeGame(String(req.body?.game ?? '')));
  });

  router.get('/api/admin/peak-hunters', requireAdmin, async (_req: Request, res: Response): Promise<void> => {
    res.json(await loadPeakHuntersState(client));
  });

  router.post('/api/admin/peak-hunters/toggle', requireAdmin, async (_req: Request, res: Response): Promise<void> => {
    res.json(await togglePeakHunters());
  });

  router.post('/api/admin/peak-hunters/spawn', requireAdmin, async (_req: Request, res: Response): Promise<void> => {
    sendResult(res, await forcePeakHuntersSpawn(client));
  });

  router.post('/api/admin/peak-hunters/give-expeditions', requireAdmin, async (req: Request, res: Response): Promise<void> => {
    sendResult(res, await givePeakHuntersExpeditions(req.body?.tier, req.body?.amount));
  });

  router.get('/api/admin/guild-meta', requireAdmin, (_req: Request, res: Response): void => {
    const meta = loadGuildMeta(client);
    if (meta) res.json(meta);
    else res.status(503).json({ error: 'Guild introuvable' });
  });

  router.get('/api/admin/config', requireAdmin, async (_req: Request, res: Response): Promise<void> => {
    res.json(await loadFeaturesConfig());
  });

  router.post('/api/admin/config/:feature', requireAdmin, async (req: Request, res: Response): Promise<void> => {
    sendResult(res, await updateFeatureConfig(String(req.params.feature ?? ''), req.body ?? {}));
  });

  router.get('/api/admin/game-forum', requireAdmin, async (_req: Request, res: Response): Promise<void> => {
    res.json(await loadGameForum(client));
  });

  router.post('/api/admin/game-forum/setup', requireAdmin, async (req: Request, res: Response): Promise<void> => {
    sendResult(res, await setupGameForum(client, req.body ?? {}));
  });

  router.get('/api/admin/party', requireAdmin, async (_req: Request, res: Response): Promise<void> => {
    res.json(await loadPartyAdmin(client));
  });

  router.post('/api/admin/party/events', requireAdmin, async (req: Request, res: Response): Promise<void> => {
    sendResult(res, await createPartyEvent(client, req.body ?? {}));
  });

  router.post('/api/admin/party/events/:id/start', requireAdmin, async (req: Request, res: Response): Promise<void> => {
    sendResult(res, await startPartyEvent(client, String(req.params.id)));
  });

  router.post('/api/admin/party/events/:id/end', requireAdmin, async (req: Request, res: Response): Promise<void> => {
    sendResult(res, await endPartyEvent(client, String(req.params.id), req.body ?? {}));
  });

  router.post('/api/admin/party/events/:id/image', requireAdmin, async (req: Request, res: Response): Promise<void> => {
    sendResult(res, await updatePartyEventImage(client, String(req.params.id), req.body?.image));
  });

  router.delete('/api/admin/party/events/:id', requireAdmin, async (req: Request, res: Response): Promise<void> => {
    sendResult(res, await deletePartyEvent(client, String(req.params.id)));
  });

  router.get('/api/admin/personality-test', requireAdmin, async (_req: Request, res: Response): Promise<void> => {
    res.json(await loadPersonalityTestAdmin());
  });

  router.post('/api/admin/personality-test/launch', requireAdmin, async (req: Request, res: Response): Promise<void> => {
    sendResult(res, await launchPersonalityTest(client, req.body?.subject));
  });

  router.post('/api/admin/personality-test/close', requireAdmin, async (req: Request, res: Response): Promise<void> => {
    sendResult(res, await closePersonalityTest(req.body?.testId));
  });

  router.get('/api/admin/chat-gaming', requireAdmin, async (_req: Request, res: Response): Promise<void> => {
    res.json(await loadChatGamingAdmin());
  });

  router.post('/api/admin/chat-gaming/games', requireAdmin, async (req: Request, res: Response): Promise<void> => {
    sendResult(res, await createChatGamingGame(client, req.body ?? {}));
  });

  router.put('/api/admin/chat-gaming/games/:id', requireAdmin, async (req: Request, res: Response): Promise<void> => {
    sendResult(res, await updateChatGamingGame(client, String(req.params.id), req.body ?? {}));
  });

  router.delete('/api/admin/chat-gaming/games/:id', requireAdmin, async (req: Request, res: Response): Promise<void> => {
    await deleteChatGamingGame(client, String(req.params.id));
    res.json({ ok: true });
  });

  router.get('/api/admin/voice', requireAdmin, async (_req: Request, res: Response): Promise<void> => {
    res.json(await loadVoiceAdmin(client));
  });

  router.post('/api/admin/voice', requireAdmin, async (req: Request, res: Response): Promise<void> => {
    await updateVoiceAdmin(req.body ?? {});
    res.json({ ok: true });
  });

  router.post('/api/admin/voice/join-channels', requireAdmin, async (req: Request, res: Response): Promise<void> => {
    sendResult(res, await addVoiceJoinChannel(client, req.body?.channelId));
  });

  router.delete('/api/admin/voice/join-channels/:id', requireAdmin, async (req: Request, res: Response): Promise<void> => {
    await removeVoiceJoinChannel(String(req.params.id));
    res.json({ ok: true });
  });

  router.get('/api/admin/activity-roles', requireAdmin, async (_req: Request, res: Response): Promise<void> => {
    res.json(await loadActivityRoles(client));
  });

  router.post('/api/admin/activity-roles', requireAdmin, async (req: Request, res: Response): Promise<void> => {
    await updateActivityRoles(req.body ?? {});
    res.json({ ok: true });
  });

  router.get('/api/admin/payroll', requireAdmin, async (_req: Request, res: Response): Promise<void> => {
    res.json(await loadPayrollConfig());
  });

  router.post('/api/admin/payroll', requireAdmin, async (req: Request, res: Response): Promise<void> => {
    await updatePayrollConfig(req.body ?? {});
    res.json({ ok: true });
  });

  router.get('/api/admin/payroll/preview', requireAdmin, async (req: Request, res: Response): Promise<void> => {
    res.json(await previewPayroll(req.query));
  });

  router.post('/api/admin/activity-roles/run', requireAdmin, async (_req: Request, res: Response): Promise<void> => {
    await runWeeklyRotation(client);
    res.json({ ok: true });
  });

  return router;
}
