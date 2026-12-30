import { sendAdminResult as send } from '../../../admin/admin-result';
import { defineActivityAdminEndpoints } from './activity-admin-endpoints';

export default defineActivityAdminEndpoints((router, { services: { games } }) => {
  router.get('/quiz', async (_req, res) => {
    res.json(await games.quiz());
  });

  router.post('/quiz/repost', async (_req, res) => {
    send(res, await games.repostQuiz());
  });

  router.post('/quiz/reveal', async (_req, res) => {
    await games.revealQuiz();
    res.json({ ok: true });
  });

  router.get('/arcade', async (_req, res) => {
    res.json(await games.arcade());
  });

  router.post('/arcade/schedule/generate', async (_req, res) => {
    await games.regenerateSchedule();
    res.json({ ok: true });
  });

  router.post('/arcade/recap/preview', async (_req, res) => {
    await games.previewRecap();
    res.json({ ok: true });
  });

  router.post('/arcade/bingo/spawn', async (_req, res) => {
    send(res, await games.spawnBingo());
  });

  router.post('/arcade/bingo/cooldown', async (req, res) => {
    send(res, await games.setBingoCooldown(req.body?.seconds));
  });

  router.get('/arcade/bingo/attempts-repair', async (_req, res) => {
    res.json(await games.previewBingoAttemptsRepair());
  });

  router.post('/arcade/bingo/attempts-repair', async (req, res) => {
    if (req.body?.apply !== true) {
      res.json(await games.previewBingoAttemptsRepair());
      return;
    }
    const confirmed = Array.isArray(req.body.fixes)
      ? req.body.fixes.filter(
          (f: unknown): f is { userId: string; before: number } =>
            typeof (f as { userId?: unknown })?.userId === 'string' && Number.isInteger((f as { before?: unknown })?.before),
        )
      : [];
    res.json(await games.applyBingoAttemptsRepair(confirmed));
  });

  router.post('/arcade/juste-prix/spawn', async (_req, res) => {
    send(res, await games.spawnJustePrix());
  });

  router.post('/arcade/avalanche/spawn', async (_req, res) => {
    send(res, await games.spawnAvalanche());
  });

  router.post('/arcade/enigme/spawn', async (_req, res) => {
    send(res, await games.spawnEnigme());
  });

  router.post('/arcade/enigme/resolve', async (_req, res) => {
    send(res, await games.resolveEnigme());
  });

  router.post('/arcade/toggle-all', async (req, res) => {
    res.json(await games.toggleAllArcade(Boolean(req.body?.enabled)));
  });

  router.post('/arcade/toggle', async (req, res) => {
    send(res, await games.toggleArcadeGame(String(req.body?.game ?? '')));
  });

  router.get('/game-forum', async (_req, res) => {
    res.json(await games.gameForum());
  });

  router.post('/game-forum/setup', async (req, res) => {
    send(res, await games.setupGameForum(req.body ?? {}));
  });
});
