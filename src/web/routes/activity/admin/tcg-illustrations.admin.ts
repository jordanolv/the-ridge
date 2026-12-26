import type { Response } from 'express';
import { TCG_ILLUSTRATION_PHOTO_MAX_BYTES } from '../../../../features/tcg/tcg-illustration.types';
import { sendAdminResult } from '../../../admin/admin-result';
import { activityUser } from '../activity-endpoints';
import { defineActivityAdminEndpoints } from './activity-admin-endpoints';
import { rawUpload, uploadedBody } from './raw-upload';

const readPhoto = rawUpload(TCG_ILLUSTRATION_PHOTO_MAX_BYTES, 'Photo trop lourde (10 Mo maximum)');

const SERVED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

/** Photos de membres et candidates restent derrière l'accès admin : jamais de cache, jamais d'exécution dans le navigateur. */
export default defineActivityAdminEndpoints((router, { services: { tcg } }) => {
  const studio = tcg.illustrations;

  function guildOf(res: Response): string | null {
    const guildId = tcg.guildId();
    if (!guildId) res.status(503).json({ error: 'GUILD_ID absent : serveur Discord inconnu' });
    return guildId;
  }

  router.get('/tcg/illustrations', async (_req, res) => {
    const guildId = guildOf(res);
    if (guildId) res.json(await studio.view(guildId));
  });

  router.put('/tcg/illustrations/catalog', async (req, res) => {
    const guildId = guildOf(res);
    if (guildId) sendAdminResult(res, await studio.saveCatalog(guildId, req.body));
  });

  router.post('/tcg/illustrations/style-references', readPhoto, async (req, res) => {
    const guildId = guildOf(res);
    if (guildId) sendAdminResult(res, await studio.addStyleReference(guildId, uploadedBody(req.body)));
  });

  router.delete('/tcg/illustrations/style-references/:fileId', async (req, res) => {
    const guildId = guildOf(res);
    if (guildId) sendAdminResult(res, await studio.removeStyleReference(guildId, req.params.fileId));
  });

  router.post('/tcg/illustrations/subjects', async (req, res) => {
    const guildId = guildOf(res);
    if (guildId) sendAdminResult(res, await studio.saveSubject(guildId, activityUser(res).id, req.body));
  });

  router.post('/tcg/illustrations/subjects/:memberId/photos', readPhoto, async (req, res) => {
    const guildId = guildOf(res);
    if (guildId) sendAdminResult(res, await studio.addPhoto(guildId, String(req.params.memberId), uploadedBody(req.body)));
  });

  router.delete('/tcg/illustrations/subjects/:memberId/photos/:fileId', async (req, res) => {
    const guildId = guildOf(res);
    if (guildId) sendAdminResult(res, await studio.removePhoto(guildId, req.params.memberId, req.params.fileId));
  });

  router.delete('/tcg/illustrations/subjects/:memberId', async (req, res) => {
    const guildId = guildOf(res);
    if (guildId) sendAdminResult(res, await studio.removeSubject(guildId, req.params.memberId));
  });

  router.post('/tcg/illustrations/estimate', async (req, res) => {
    const guildId = guildOf(res);
    if (guildId) sendAdminResult(res, await studio.estimate(guildId, req.body?.plan));
  });

  router.post('/tcg/illustrations/lots', async (req, res) => {
    const guildId = guildOf(res);
    if (guildId) sendAdminResult(res, await studio.createLot(guildId, activityUser(res).id, req.body));
  });

  router.get('/tcg/illustrations/lots/:lotId', async (req, res) => {
    const guildId = guildOf(res);
    if (guildId) sendAdminResult(res, await studio.lot(guildId, req.params.lotId));
  });

  router.post('/tcg/illustrations/lots/:lotId/cancel', async (req, res) => {
    const guildId = guildOf(res);
    if (guildId) sendAdminResult(res, await studio.cancelLot(guildId, req.params.lotId));
  });

  router.post('/tcg/illustrations/items/:itemId/review', async (req, res) => {
    const guildId = guildOf(res);
    if (guildId) sendAdminResult(res, await studio.review(guildId, req.params.itemId, req.body?.decision));
  });

  router.get('/tcg/illustrations/items/:itemId/estimate', async (req, res) => {
    const guildId = guildOf(res);
    if (guildId) sendAdminResult(res, await studio.regenerationEstimate(guildId, req.params.itemId));
  });

  router.post('/tcg/illustrations/items/:itemId/regenerate', async (req, res) => {
    const guildId = guildOf(res);
    if (guildId) sendAdminResult(res, await studio.regenerate(guildId, req.params.itemId, req.body));
  });

  router.post('/tcg/illustrations/items/:itemId/assign', async (req, res) => {
    const guildId = guildOf(res);
    if (guildId) sendAdminResult(res, await studio.assign(guildId, req.params.itemId, req.body));
  });

  router.get('/tcg/illustrations/files/:fileId', async (req, res) => {
    const guildId = guildOf(res);
    if (!guildId) return;
    const found = await studio.file(guildId, req.params.fileId);
    if (!found || !SERVED_TYPES.has(found.file.contentType)) {
      res.status(404).json({ error: 'Fichier introuvable' });
      return;
    }
    res.set({
      'Content-Type': found.file.contentType,
      'Content-Disposition': 'inline',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cross-Origin-Resource-Policy': 'same-origin',
    });
    res.send(found.data);
  });
});
