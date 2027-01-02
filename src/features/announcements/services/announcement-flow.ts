import {
  ChannelType,
  MessageFlags,
  PermissionFlagsBits,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type MessageCreateOptions,
  type ModalSubmitInteraction,
} from 'discord.js';
import { announcementButton } from '../../../shared/announcements/announcement-buttons';
import type { PanelFile } from '../../../shared/discord/panel-messages';
import { ANNOUNCEMENT_BANNER_MAX_BYTES, BANNER_FORMATS_LABEL, bannerFromBytes, uploadedBannerRefusal } from './announcement-banner';
import type { AnnouncementBatch, AnnouncementDraft, AnnouncementDraftStore, DraftBanner, DraftStore } from './announcement-drafts';
import { announcementModal, announcementNotice, parseAnnouncementCustomId, previewPayload, publicationPayload, type AnnouncementAction } from './announcement-message';
import { announcementTemplate, type AnnouncementTemplate } from './announcement-templates';

export const ANNOUNCEMENT_CHANNEL_TYPES = [ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildVoice] as const;
export const TEMPLATE_BUTTON = 'modele';
export const NO_BUTTON = 'aucun';

export interface AnnouncementChannel {
  canPost: boolean;
  canAttach: boolean;
  send(payload: MessageCreateOptions): Promise<{ url: string }>;
}

export interface AnnouncementDeps {
  drafts: AnnouncementDraftStore;
  batches: DraftStore<AnnouncementBatch>;
  ownerId(): string | undefined;
  channel(guildId: string, channelId: string): Promise<AnnouncementChannel | null>;
  download(url: string): Promise<Buffer>;
  defaultBanner(file: string): PanelFile | null;
  published(draft: AnnouncementDraft, url: string): Promise<void>;
}

const MAX_MB = ANNOUNCEMENT_BANNER_MAX_BYTES / (1024 * 1024);

export const ANNOUNCEMENT_REPLIES = {
  refused: 'Cette commande est réservée aux administrateurs du serveur.',
  unknownTemplate: 'Modèle inconnu.',
  unsupportedChannel: 'Choisis un salon textuel, d’annonces ou vocal : les boutons de l’Activity ne s’ouvrent pas dans un fil.',
  missingPermission: (channelId: string) => `Il me manque *Voir le salon* ou *Envoyer des messages* dans <#${channelId}>.`,
  bannerTooLarge: `La bannière dépasse ${MAX_MB} Mo.`,
  bannerNotImage: `La bannière doit être une image (${BANNER_FORMATS_LABEL}).`,
  expired: 'Ce brouillon a expiré ou a déjà été publié : relance `/annonce`.',
  notAuthor: 'Seul l’auteur de ce brouillon peut le modifier ou le publier.',
  cancelled: 'Annonce annulée : rien n’a été publié.',
  published: (channelId: string, url: string) => `✅ Annonce publiée dans <#${channelId}> : ${url}`,
  publishedWithoutBanner: 'Publiée sans bannière : il me manque *Joindre des fichiers* dans ce salon.',
  failed: (reason: string) => `⚠️ La publication a échoué (${reason}). Le brouillon est conservé : réessaie avec « Publier ».`,
};

const NOTES = {
  bannerDownload: 'Bannière jointe illisible : l’annonce partira sans. Relance `/annonce` avec une autre image si besoin.',
  bannerMissing: 'Bannière par défaut introuvable : l’annonce partira sans.',
};

export const ephemeral = (content: string) => ({ content, flags: MessageFlags.Ephemeral as const, allowedMentions: { parse: [] as [] } });

function chosenButton(template: AnnouncementTemplate, choice: string | null): string | null {
  if (!choice || choice === TEMPLATE_BUTTON) return template.buttonId;
  if (choice === NO_BUTTON) return null;
  return announcementButton(choice)?.id ?? template.buttonId;
}

function chosenBanner(template: AnnouncementTemplate, upload: { url: string; size: number; contentType: string | null } | null, withoutBanner: boolean): DraftBanner {
  if (withoutBanner) return { kind: 'none' };
  if (upload) return { kind: 'upload', attachment: upload };
  return template.bannerFile ? { kind: 'default', file: template.bannerFile } : { kind: 'none' };
}

const addNote = (draft: AnnouncementDraft, note: string) => {
  if (!draft.notes.includes(note)) draft.notes.push(note);
};

export async function resolveBanner(draft: AnnouncementDraft, deps: AnnouncementDeps): Promise<PanelFile | null> {
  const banner = draft.banner;
  if (banner.kind === 'none') return null;
  if (banner.kind === 'ready') return banner.file;
  if (banner.kind === 'default') {
    const file = deps.defaultBanner(banner.file);
    if (!file) addNote(draft, NOTES.bannerMissing);
    return file;
  }
  const file = await deps.download(banner.attachment.url).then(bannerFromBytes, () => null);
  draft.banner = file ? { kind: 'ready', file } : { kind: 'none' };
  if (!file) addNote(draft, NOTES.bannerDownload);
  return file;
}

/** Droits, salon et permissions du bot, communs aux deux modes : `null` quand la commande a déjà répondu un refus. */
export async function announcementTarget(interaction: ChatInputCommandInteraction, deps: AnnouncementDeps): Promise<string | null> {
  if (!interaction.inGuild() || !interaction.memberPermissions.has(PermissionFlagsBits.Administrator)) {
    await interaction.reply(ephemeral(ANNOUNCEMENT_REPLIES.refused));
    return null;
  }
  const channel = interaction.options.getChannel('salon', true);
  if (!(ANNOUNCEMENT_CHANNEL_TYPES as readonly ChannelType[]).includes(channel.type)) {
    await interaction.reply(ephemeral(ANNOUNCEMENT_REPLIES.unsupportedChannel));
    return null;
  }
  const target = await deps.channel(interaction.guildId, channel.id);
  if (!target?.canPost) {
    await interaction.reply(ephemeral(ANNOUNCEMENT_REPLIES.missingPermission(channel.id)));
    return null;
  }
  return channel.id;
}

export async function startAnnouncement(interaction: ChatInputCommandInteraction, deps: AnnouncementDeps): Promise<void> {
  const channelId = await announcementTarget(interaction, deps);
  if (!channelId || !interaction.inGuild()) return;

  const template = announcementTemplate(interaction.options.getString('modele', true), { ownerId: deps.ownerId() });
  if (!template) {
    await interaction.reply(ephemeral(ANNOUNCEMENT_REPLIES.unknownTemplate));
    return;
  }

  const attachment = interaction.options.getAttachment('banniere');
  const upload = attachment ? { url: attachment.url, size: attachment.size, contentType: attachment.contentType } : null;
  const refusal = upload ? uploadedBannerRefusal(upload) : null;
  if (refusal) {
    await interaction.reply(ephemeral(refusal === 'too-large' ? ANNOUNCEMENT_REPLIES.bannerTooLarge : ANNOUNCEMENT_REPLIES.bannerNotImage));
    return;
  }

  const draft = deps.drafts.create({
    userId: interaction.user.id,
    guildId: interaction.guildId,
    channelId,
    templateId: template.id,
    title: template.title,
    body: template.body,
    buttonId: chosenButton(template, interaction.options.getString('bouton')),
    buttonLabel: '',
    banner: chosenBanner(template, upload, interaction.options.getBoolean('sans_banniere') ?? false),
  });
  await interaction.showModal(announcementModal(draft));
}

function authorDraft(deps: AnnouncementDeps, draftId: string, userId: string): AnnouncementDraft | 'expired' | 'not-author' {
  const draft = deps.drafts.get(draftId);
  if (!draft) return 'expired';
  return draft.userId === userId ? draft : 'not-author';
}

const refusalText = (refusal: 'expired' | 'not-author') => (refusal === 'expired' ? ANNOUNCEMENT_REPLIES.expired : ANNOUNCEMENT_REPLIES.notAuthor);

const field = (interaction: ModalSubmitInteraction, id: string) => (interaction.fields.fields.has(id) ? interaction.fields.getTextInputValue(id) : '');

export async function submitAnnouncementModal(interaction: ModalSubmitInteraction, deps: AnnouncementDeps): Promise<void> {
  const parsed = parseAnnouncementCustomId(interaction.customId);
  if (parsed?.action !== 'modal') return;
  const draft = authorDraft(deps, parsed.draftId, interaction.user.id);
  if (typeof draft === 'string') {
    await interaction.reply(ephemeral(refusalText(draft)));
    return;
  }

  draft.title = field(interaction, 'title').trim();
  draft.body = field(interaction, 'body').trim();
  draft.buttonLabel = field(interaction, 'buttonLabel').trim();

  if (interaction.isFromMessage()) await interaction.deferUpdate();
  else await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  await interaction.editReply(previewPayload(draft, await resolveBanner(draft, deps)));
}

async function publish(interaction: ButtonInteraction, deps: AnnouncementDeps, draft: AnnouncementDraft): Promise<void> {
  deps.drafts.take(draft.id);
  await interaction.deferUpdate();
  const failed = async (reason: string) => {
    deps.drafts.restore(draft);
    await interaction.followUp(ephemeral(ANNOUNCEMENT_REPLIES.failed(reason)));
  };

  const channel = await deps.channel(draft.guildId, draft.channelId).catch(() => null);
  if (!channel?.canPost) return failed('salon introuvable ou droits manquants');

  const banner = await resolveBanner(draft, deps);
  const attached = banner && channel.canAttach ? banner : null;
  let url: string;
  try {
    ({ url } = await channel.send(publicationPayload(draft, attached)));
  } catch (error) {
    return failed(error instanceof Error ? error.message.slice(0, 200) : 'erreur Discord');
  }

  const lines = [ANNOUNCEMENT_REPLIES.published(draft.channelId, url), ...(banner && !attached ? [ANNOUNCEMENT_REPLIES.publishedWithoutBanner] : [])];
  await interaction.editReply(announcementNotice(lines.join('\n')));
  await deps.published(draft, url).catch(() => undefined);
}

const INDIVIDUAL_BUTTONS = new Set<AnnouncementAction>(['publish', 'edit', 'cancel']);

export async function handleAnnouncementButton(interaction: ButtonInteraction, deps: AnnouncementDeps): Promise<void> {
  const parsed = parseAnnouncementCustomId(interaction.customId);
  if (!parsed || !INDIVIDUAL_BUTTONS.has(parsed.action)) return;
  const draft = authorDraft(deps, parsed.draftId, interaction.user.id);
  if (typeof draft === 'string') {
    await interaction.reply(ephemeral(refusalText(draft)));
    return;
  }

  if (parsed.action === 'edit') {
    await interaction.showModal(announcementModal(draft));
  } else if (parsed.action === 'cancel') {
    deps.drafts.delete(draft.id);
    await interaction.update(announcementNotice(ANNOUNCEMENT_REPLIES.cancelled));
  } else {
    await publish(interaction, deps, draft);
  }
}
