import { readTcgAsset } from '../../../features/tcg/services/tcg.runtime';
import { sniffImageType } from '../../../features/tcg/services/tcg-image.validation';
import { defineActivityEndpoints } from './activity-endpoints';

export default defineActivityEndpoints(router => {
  router.get('/api/tcg/assets/:id', async (req, res) => {
    const asset = await readTcgAsset(req.params.id).catch(() => null);
    const contentType = asset ? sniffImageType(asset.data) : null;
    if (!asset || contentType !== asset.contentType) {
      res.status(404).set('Cache-Control', 'no-store').json({ error: 'Illustration introuvable' });
      return;
    }
    res.set({
      'Content-Type': contentType,
      'Content-Length': String(asset.data.length),
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': 'public, max-age=31536000, immutable',
      ETag: `"${asset.sha256}"`,
    });
    res.end(asset.data);
  });
});
