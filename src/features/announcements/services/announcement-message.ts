import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
  ModalBuilder,
  TextDisplayBuilder,
  TextInputBuilder,
  TextInputStyle,
  type InteractionEditReplyOptions,
  type MessageCreateOptions,
} from 'discord.js';
import { announcementButton } from '../../../shared/announcements/announcement-buttons';
import type { PanelFile } from '../../../shared/discord/panel-messages';
import type { AnnouncementDraft } from './announcement-drafts';

export const ANNOUNCEMENT_ID_PREFIX = 'annonce:';
export const ANNOUNCEMENT_TITLE_MAX = 150;
export const ANNOUNCEMENT_BODY_MAX = 1800;
export const ANNOUNCEMENT_BUTTON_LABEL_MAX = 80;

const ACCENT = 0x4db2f0;
export const NO_MENTIONS = { parse: [] as [] };
const MENTION = /@everyone|@here|<@[!&]?\d+>/;

export type AnnouncementAction = 'modal' | 'publish' | 'edit' | 'cancel' | 'publish-batch' | 'cancel-batch';

export const announcementCustomId = (action: AnnouncementAction, draftId: string) => `${ANNOUNCEMENT_ID_PREFIX}${action}:${draftId}`;

export function parseAnnouncementCustomId(customId: string): { action: AnnouncementAction; draftId: string } | null {
  const match = /^annonce:(modal|publish|edit|cancel|publish-batch|cancel-batch):([\w-]+)$/.exec(customId);
  return match ? { action: match[1] as AnnouncementAction, draftId: match[2] } : null;
}

export const announcementNonce = (draftId: string) => `annonce-${draftId}`;

export const hasMention = (draft: Pick<AnnouncementDraft, 'title' | 'body'>) => MENTION.test(`${draft.title}\n${draft.body}`);

export function announcementText({ title, body }: Pick<AnnouncementDraft, 'title' | 'body'>): string {
  const heading = title.trim();
  return heading ? `## ${heading}\n${body.trim()}` : body.trim();
}

function announcementActionButton(draft: AnnouncementDraft, disabled: boolean): ButtonBuilder | null {
  const target = announcementButton(draft.buttonId);
  if (!target) return null;
  return new ButtonBuilder()
    .setCustomId(target.customId)
    .setEmoji(target.emoji)
    .setLabel(draft.buttonLabel.trim() || target.label)
    .setStyle(ButtonStyle.Primary)
    .setDisabled(disabled);
}

export function announcementContainer(draft: AnnouncementDraft, banner: PanelFile | null, { preview }: { preview: boolean }): ContainerBuilder {
  const container = new ContainerBuilder().setAccentColor(ACCENT);
  if (banner) container.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${banner.name}`)));
  container.addTextDisplayComponents(new TextDisplayBuilder().setContent(announcementText(draft)));
  const button = announcementActionButton(draft, preview);
  if (button) container.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(button));
  return container;
}

export const announcementFiles = (banner: PanelFile | null) => (banner ? [{ attachment: banner.data, name: banner.name }] : []);

export function publicationPayload(draft: AnnouncementDraft, banner: PanelFile | null): MessageCreateOptions {
  return {
    components: [announcementContainer(draft, banner, { preview: false })],
    files: announcementFiles(banner),
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: NO_MENTIONS,
    nonce: announcementNonce(draft.id),
    enforceNonce: true,
  };
}

export function previewNotes(draft: AnnouncementDraft): string[] {
  const notes = [...draft.notes];
  if (hasMention(draft)) notes.push('Les mentions s’afficheront sans notifier personne.');
  return notes;
}

export function previewPayload(draft: AnnouncementDraft, banner: PanelFile | null) {
  const header = [`-# Aperçu privé : rien n’est publié. Destination : <#${draft.channelId}>. Le bouton est désactivé dans l’aperçu.`, ...previewNotes(draft).map(note => `-# ⚠️ ${note}`)].join('\n');
  const actions = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(announcementCustomId('publish', draft.id)).setLabel('Publier').setEmoji('📣').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(announcementCustomId('edit', draft.id)).setLabel('Modifier le texte').setEmoji('✏️').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(announcementCustomId('cancel', draft.id)).setLabel('Annuler').setStyle(ButtonStyle.Danger),
  );
  return {
    components: [new TextDisplayBuilder().setContent(header), announcementContainer(draft, banner, { preview: true }), actions],
    files: announcementFiles(banner),
    attachments: [],
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: NO_MENTIONS,
  } satisfies InteractionEditReplyOptions;
}

export function announcementNotice(text: string) {
  return {
    components: [new TextDisplayBuilder().setContent(text)],
    files: [],
    attachments: [],
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: NO_MENTIONS,
  } as const;
}

export function announcementModal(draft: AnnouncementDraft): ModalBuilder {
  const input = (id: string, label: string, style: TextInputStyle, value: string, maxLength: number, required: boolean) => {
    const field = new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(style).setMaxLength(maxLength).setRequired(required);
    if (value) field.setValue(value.slice(0, maxLength));
    return new ActionRowBuilder<TextInputBuilder>().addComponents(field);
  };
  const modal = new ModalBuilder()
    .setCustomId(announcementCustomId('modal', draft.id))
    .setTitle('Texte de l’annonce')
    .addComponents(
      input('title', 'Titre (facultatif)', TextInputStyle.Short, draft.title, ANNOUNCEMENT_TITLE_MAX, false),
      input('body', 'Texte', TextInputStyle.Paragraph, draft.body, ANNOUNCEMENT_BODY_MAX, true),
    );
  const target = announcementButton(draft.buttonId);
  if (target) modal.addComponents(input('buttonLabel', 'Libellé du bouton', TextInputStyle.Short, draft.buttonLabel || target.label, ANNOUNCEMENT_BUTTON_LABEL_MAX, false));
  return modal;
}
