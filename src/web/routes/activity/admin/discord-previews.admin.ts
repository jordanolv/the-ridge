import path from 'path';
import { buildDiscordPreviews, discordPreviewAttachment } from '../../../admin/discord-previews';
import { defineActivityAdminEndpoints, ACTIVITY_ADMIN_PREFIX } from './activity-admin-endpoints';

const CONTENT_TYPES: Record<string, string> = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp' };

export const discordPreviewAttachmentUrl = (previewId: string, name: string) =>
  `${ACTIVITY_ADMIN_PREFIX}/discord-previews/${encodeURIComponent(previewId)}/attachments/${encodeURIComponent(name)}`;

export default defineActivityAdminEndpoints(router => {
  router.get('/discord-previews', async (_req, res) => {
    res.json(await buildDiscordPreviews((previewId, file) => discordPreviewAttachmentUrl(previewId, file.name)));
  });

  router.get('/discord-previews/:preview/attachments/:name', async (req, res) => {
    const file = await discordPreviewAttachment(req.params.preview, req.params.name);
    const type = CONTENT_TYPES[path.extname(req.params.name).toLowerCase()];
    if (!file || !type) {
      res.status(404).json({ error: 'Pièce jointe inconnue' });
      return;
    }
    res.type(type).send(file.data);
  });
});
