import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BANNER_IDS, bannerFile } from '../../../shared/discord/banners';
import { buildDiscordPreviews, discordPreviewAttachment } from '.';

type Json = { type?: number; items?: { media: { url: string } }[]; components?: Json[]; image?: { url: string } };

const attachmentRefs = (value: unknown): string[] => (JSON.stringify(value).match(/attachment:\/\/[^"]+/g) ?? []);

test('un aperçu par bannière, construit par les vrais modèles, la bannière en tête et nulle part ailleurs', async () => {
  const view = await buildDiscordPreviews((id, file) => `/apercu/${id}/${file.name}`, new Date('2026-12-28T11:00:00Z'));
  assert.deepEqual(view.previews.map(preview => preview.id), BANNER_IDS);

  for (const preview of view.previews) {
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

test('la pièce jointe d’un aperçu est servie par son nom, rien d’autre', async () => {
  await buildDiscordPreviews(() => '');
  const banner = bannerFile('arene');
  assert.equal((await discordPreviewAttachment('arene', banner.name))?.data, banner.data);
  assert.equal(await discordPreviewAttachment('arene', bannerFile('jeux').name), null);
  assert.equal(await discordPreviewAttachment('inconnu', banner.name), null);
});
