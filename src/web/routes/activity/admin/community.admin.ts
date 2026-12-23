import { sendAdminResult as send } from '../../../admin/admin-result';
import { activityUser } from '../activity-endpoints';
import { defineActivityAdminEndpoints } from './activity-admin-endpoints';

export default defineActivityAdminEndpoints((router, { services: { community } }) => {
  router.get('/party', async (_req, res) => {
    res.json(await community.party());
  });

  router.post('/party/events', async (req, res) => {
    send(res, await community.createParty(req.body ?? {}, activityUser(res).id));
  });

  router.post('/party/events/:id/start', async (req, res) => {
    send(res, await community.startParty(String(req.params.id)));
  });

  router.post('/party/events/:id/end', async (req, res) => {
    send(res, await community.endParty(String(req.params.id), req.body ?? {}));
  });

  router.post('/party/events/:id/image', async (req, res) => {
    send(res, await community.updatePartyImage(String(req.params.id), req.body?.image));
  });

  router.delete('/party/events/:id', async (req, res) => {
    send(res, await community.deleteParty(String(req.params.id)));
  });

  router.get('/chat-gaming', async (_req, res) => {
    res.json(await community.chatGaming());
  });

  router.post('/chat-gaming/games', async (req, res) => {
    send(res, await community.createChatGamingGame(req.body ?? {}));
  });

  router.put('/chat-gaming/games/:id', async (req, res) => {
    send(res, await community.updateChatGamingGame(String(req.params.id), req.body ?? {}));
  });

  router.delete('/chat-gaming/games/:id', async (req, res) => {
    await community.deleteChatGamingGame(String(req.params.id));
    res.json({ ok: true });
  });

  router.get('/personality-test', async (_req, res) => {
    res.json(await community.personalityTest());
  });

  router.post('/personality-test/launch', async (req, res) => {
    send(res, await community.launchPersonalityTest(req.body?.subject));
  });

  router.post('/personality-test/close', async (req, res) => {
    send(res, await community.closePersonalityTest(req.body?.testId));
  });
});
