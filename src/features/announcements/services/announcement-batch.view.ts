import { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, TextDisplayBuilder, type InteractionEditReplyOptions } from 'discord.js';
import type { PanelFile } from '../../../shared/discord/panel-messages';
import type { AnnouncementBatch } from './announcement-drafts';
import { NO_MENTIONS, announcementContainer, announcementCustomId, announcementFiles, previewNotes } from './announcement-message';

export const remainingCount = (batch: AnnouncementBatch) => batch.publishedUrls.filter(url => !url).length;

const unique = (notes: string[]) => [...new Set(notes)];

export function batchPreviewPayload(batch: AnnouncementBatch, banners: readonly (PanelFile | null)[]) {
  const total = batch.items.length;
  const remaining = remainingCount(batch);
  const notes = unique([...batch.notes, ...batch.items.flatMap((item, index) => (batch.publishedUrls[index] ? [] : previewNotes(item)))]);
  const header = [
    `-# Aperçu privé : rien n’est publié. ${remaining} annonce${remaining > 1 ? 's' : ''} partiront dans cet ordre dans <#${batch.channelId}>. Les boutons sont désactivés dans l’aperçu.`,
    '-# Pour retoucher un texte, publie ce modèle seul avec `/annonce`.',
    ...notes.map(note => `-# ⚠️ ${note}`),
  ].join('\n');

  const pending = batch.items.flatMap((item, index) => (batch.publishedUrls[index] ? [] : [{ item, banner: banners[index] ?? null }]));
  const done = batch.items.flatMap((_item, index) => {
    const url = batch.publishedUrls[index];
    return url ? [new TextDisplayBuilder().setContent(`-# ✅ ${index + 1}/${total} déjà publiée : ${url}`)] : [];
  });

  const actions = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(announcementCustomId('publish-batch', batch.id))
      .setLabel(remaining === total ? `Publier les ${total}` : `Publier les ${remaining} restantes`)
      .setEmoji('📣')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(announcementCustomId('cancel-batch', batch.id)).setLabel('Annuler').setStyle(ButtonStyle.Danger),
  );

  return {
    components: [
      new TextDisplayBuilder().setContent(header),
      ...done,
      ...pending.map(({ item, banner }) => announcementContainer(item, banner, { preview: true })),
      actions,
    ],
    files: pending.flatMap(({ banner }) => announcementFiles(banner)),
    attachments: [],
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: NO_MENTIONS,
  } satisfies InteractionEditReplyOptions;
}
