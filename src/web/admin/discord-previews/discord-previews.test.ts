import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BANNER_IDS, bannerFile } from '../../../shared/discord/banners';
import { buildDiscordPreviews, discordPreviewAttachment } from '.';
import type { DiscordPreviewsView } from './discord-previews.types';
import { buildSamplePreviews, SAMPLE_PATH } from './sample';

type Json = { type?: number; items?: { media: { url: string } }[]; components?: Json[]; image?: { url: string } };

const attachmentRefs = (value: unknown): string[] => (JSON.stringify(value).match(/attachment:\/\/[^"]+/g) ?? []);

test('un aperçu par bannière, construit par les vrais modèles, la bannière en tête et nulle part ailleurs', async () => {
  const view = await buildDiscordPreviews((id, file) => `/apercu/${id}/${file.name}`, new Date('2026-12-28T11:00:00Z'));
  const withBanner = view.previews.filter(preview => preview.banner);
  assert.deepEqual(withBanner.map(preview => preview.id), BANNER_IDS);
  for (const preview of view.previews.filter(candidate => !candidate.banner)) {
    const attached = preview.messages.flatMap(message => message.attachments.map(attachment => `attachment://${attachment.name}`));
    assert.deepEqual(attachmentRefs(preview.messages), attached, preview.id);
  }

  for (const preview of withBanner) {
    const banner = bannerFile(preview.banner as (typeof BANNER_IDS)[number]);
    const [first] = preview.messages;
    assert.deepEqual(preview.messages.flatMap(message => message.attachments), [{ name: banner.name, url: `/apercu/${preview.id}/${banner.name}` }], preview.id);
    assert.deepEqual(attachmentRefs(preview.messages), [`attachment://${banner.name}`], preview.id);

    if (first.componentsV2) {
      const [container] = first.components as Json[];
      assert.equal(container.components?.[0].items?.[0].media.url, `attachment://${banner.name}`, preview.id);
    } else {
      assert.equal((first.embeds as Json[])[0].image?.url, `attachment://${banner.name}`, preview.id);
      assert.equal(first.components.length, 0);
    }
  }
});

test('l’annonce des portraits montre la bannière validée dans son embed, jointe au message', async () => {
  const view = await buildDiscordPreviews((id, file) => `/apercu/${id}/${file.name}`);
  const preview = view.previews.find(candidate => candidate.id === 'annonce-photos');
  const [message] = preview?.messages ?? [];
  assert.deepEqual(message?.attachments, [{ name: 'annonce-photos.jpg', url: '/apercu/annonce-photos/annonce-photos.jpg' }]);
  assert.equal((message?.embeds as Json[])[0].image?.url, 'attachment://annonce-photos.jpg');
});

test('la pièce jointe d’un aperçu est servie par son nom, rien d’autre', async () => {
  await buildDiscordPreviews(() => '');
  const banner = bannerFile('arene');
  assert.equal((await discordPreviewAttachment('arene', banner.name))?.data, banner.data);
  assert.equal(await discordPreviewAttachment('arene', bannerFile('jeux').name), null);
  assert.equal(await discordPreviewAttachment('inconnu', banner.name), null);
});

test('l’aperçu hors Discord de l’Activity suit les vrais modèles (sinon : npm run preview:discord-sample)', async () => {
  const committed = JSON.parse(readFileSync(SAMPLE_PATH, 'utf-8')) as DiscordPreviewsView;
  const fresh = await buildSamplePreviews();
  const comparable = (view: DiscordPreviewsView) => ({
    ...view,
    previews: view.previews.map(preview => (preview.id === 'patchnotes' ? { ...preview, messages: preview.messages.map(message => message.attachments) } : preview)),
  });
  assert.deepEqual(comparable(committed), comparable(JSON.parse(JSON.stringify(fresh))));
});
