import express, { type NextFunction, type Request, type Response } from 'express';
import { TCG_IMAGE_MAX_BYTES } from '../../../../features/tcg/tcg.types';
import { sendAdminResult } from '../../../admin/admin-result';
import { defineActivityAdminEndpoints } from './activity-admin-endpoints';

const UPLOAD_LIMIT = TCG_IMAGE_MAX_BYTES + 64 * 1024;

const rawImage = express.raw({ type: () => true, limit: UPLOAD_LIMIT });

function readImage(req: Request, res: Response, next: NextFunction): void {
  rawImage(req, res, error => {
    if (!error) return next();
    const status = (error as { status?: number }).status === 413 ? 413 : 400;
    res.status(status).json({ error: status === 413 ? 'Image trop lourde (2 Mo maximum)' : 'Fichier illisible' });
  });
}

export default defineActivityAdminEndpoints((router, { services: { tcg } }) => {
  function guildOf(res: Response): string | null {
    const guildId = tcg.guildId();
    if (!guildId) res.status(503).json({ error: 'GUILD_ID absent : serveur Discord inconnu' });
    return guildId;
  }

  router.get('/tcg', async (_req, res) => {
    const guildId = guildOf(res);
    if (guildId) res.json(await tcg.catalog.workshop(guildId));
  });

  router.post('/tcg/sets', async (req, res) => {
    const guildId = guildOf(res);
    if (guildId) sendAdminResult(res, await tcg.catalog.createSet(guildId, req.body));
  });

  router.put('/tcg/sets/:setId', async (req, res) => {
    const guildId = guildOf(res);
    if (guildId) sendAdminResult(res, await tcg.catalog.updateSet(guildId, req.params.setId, req.body));
  });

  router.get('/tcg/sets/:setId/cards', async (req, res) => {
    const guildId = guildOf(res);
    if (guildId) sendAdminResult(res, await tcg.catalog.setCards(guildId, req.params.setId));
  });

  router.post('/tcg/sets/:setId/cards', async (req, res) => {
    const guildId = guildOf(res);
    if (guildId) sendAdminResult(res, await tcg.catalog.createCard(guildId, req.params.setId, req.body));
  });

  router.put('/tcg/cards/:cardId', async (req, res) => {
    const guildId = guildOf(res);
    if (guildId) sendAdminResult(res, await tcg.catalog.updateCard(guildId, req.params.cardId, req.body));
  });

  router.delete('/tcg/cards/:cardId', async (req, res) => {
    const guildId = guildOf(res);
    if (guildId) sendAdminResult(res, await tcg.catalog.deleteCard(guildId, req.params.cardId));
  });

  router.post('/tcg/assets', readImage, async (req, res) => {
    const guildId = guildOf(res);
    const kind = req.query.kind === 'overlay' ? 'overlay' : 'illustration';
    if (guildId) sendAdminResult(res, await tcg.catalog.uploadImage(guildId, Buffer.isBuffer(req.body) ? req.body : null, kind));
  });

  router.put('/tcg/overlays', async (req, res) => {
    const guildId = guildOf(res);
    if (guildId) sendAdminResult(res, await tcg.catalog.saveOverlay(guildId, req.body));
  });

  router.put('/tcg/styles', async (req, res) => {
    const guildId = guildOf(res);
    if (guildId) sendAdminResult(res, await tcg.catalog.saveStyle(guildId, req.body));
  });

  router.get('/tcg/boosters', async (_req, res) => {
    const guildId = guildOf(res);
    if (guildId) res.json(await tcg.boosters.list(guildId));
  });

  router.post('/tcg/boosters', async (req, res) => {
    const guildId = guildOf(res);
    if (guildId) sendAdminResult(res, await tcg.boosters.create(guildId, req.body));
  });

  router.put('/tcg/boosters/:boosterId', async (req, res) => {
    const guildId = guildOf(res);
    if (guildId) sendAdminResult(res, await tcg.boosters.update(guildId, req.params.boosterId, req.body));
  });

  router.delete('/tcg/boosters/:boosterId', async (req, res) => {
    const guildId = guildOf(res);
    if (guildId) sendAdminResult(res, await tcg.boosters.remove(guildId, req.params.boosterId));
  });

  router.get('/tcg/trades', async (_req, res) => {
    const guildId = guildOf(res);
    if (guildId) res.json(await tcg.tradeLog(guildId));
  });

  router.put('/tcg/config', async (req, res) => {
    const guildId = guildOf(res);
    if (guildId) sendAdminResult(res, await tcg.boosters.updateConfig(guildId, req.body));
  });

  router.get('/tcg/transition', async (_req, res) => {
    const guildId = guildOf(res);
    if (guildId) res.json(await tcg.transition.preview(guildId));
  });

  router.post('/tcg/transition', async (req, res) => {
    const guildId = guildOf(res);
    if (!guildId) return;
    if (req.body?.confirm !== true) {
      res.status(400).json({ error: 'Confirmation requise' });
      return;
    }
    sendAdminResult(res, await tcg.transition.activate(guildId));
  });
});
