import { MessageFlags, type ButtonInteraction, type ChatInputCommandInteraction } from 'discord.js';
import type { PanelFile } from '../../../shared/discord/panel-messages';
import type { AnnouncementBatch, AnnouncementDraft } from './announcement-drafts';
import { batchPreviewPayload, remainingCount } from './announcement-batch.view';
import { ANNOUNCEMENT_REPLIES, announcementTarget, ephemeral, resolveBanner, type AnnouncementDeps } from './announcement-flow';
import { announcementNotice, parseAnnouncementCustomId, publicationPayload } from './announcement-message';
import { announcementBatchTemplates } from './announcement-templates';

export const BATCH_REPLIES = {
  ignoredOptions: 'Mode groupé : les options « bouton » et « banniere » sont ignorées, chaque annonce garde celles de son modèle.',
  published: (channelId: string, urls: readonly string[]) =>
    [`✅ Les ${urls.length} annonces sont publiées dans <#${channelId}> :`, ...urls.map((url, index) => `${index + 1}. ${url}`)].join('\n'),
  partial: (published: number, total: number, reason: string) =>
    `⚠️ ${published}/${total} annonces publiées, la suivante a échoué (${reason}). Réessaie avec « Publier les restantes » : celles déjà parties ne repartent pas.`,
  failed: (reason: string) => `⚠️ Rien n’a été publié (${reason}). Le brouillon est conservé : réessaie avec « Publier ».`,
  cancelled: 'Annonces annulées : rien n’a été publié.',
  cancelledAfterPartial: 'Annonces restantes abandonnées : celles déjà publiées restent en place.',
  withoutBanner: 'Publiées sans bannière : il me manque *Joindre des fichiers* dans ce salon.',
};

const errorReason = (error: unknown) => (error instanceof Error ? error.message.slice(0, 200) : 'erreur Discord');

const batchItem = (batch: AnnouncementBatch, index: number, fields: Pick<AnnouncementDraft, 'templateId' | 'title' | 'body' | 'buttonId' | 'banner'>): AnnouncementDraft => ({
  ...fields,
  id: `${batch.id}-${index}`,
  userId: batch.userId,
  guildId: batch.guildId,
  channelId: batch.channelId,
  buttonLabel: '',
  notes: [],
  expiresAt: batch.expiresAt,
});

const batchBanners = (batch: AnnouncementBatch, deps: AnnouncementDeps) => Promise.all(batch.items.map(item => resolveBanner(item, deps)));

export async function startAnnouncementBatch(interaction: ChatInputCommandInteraction, deps: AnnouncementDeps): Promise<void> {
  const channelId = await announcementTarget(interaction, deps);
  if (!channelId || !interaction.inGuild()) return;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const withoutBanner = interaction.options.getBoolean('sans_banniere') ?? false;
  const ignoresOptions = Boolean(interaction.options.getString('bouton') || interaction.options.getAttachment('banniere'));
  const batch = deps.batches.add({
    userId: interaction.user.id,
    guildId: interaction.guildId,
    channelId,
    items: [],
    publishedUrls: [],
    notes: ignoresOptions ? [BATCH_REPLIES.ignoredOptions] : [],
  });
  batch.items = announcementBatchTemplates({ ownerId: deps.ownerId() }).map((template, index) =>
    batchItem(batch, index, {
      templateId: template.id,
      title: template.title,
      body: template.body,
      buttonId: template.buttonId,
      banner: !withoutBanner && template.bannerFile ? { kind: 'default', file: template.bannerFile } : { kind: 'none' },
    }),
  );
  batch.publishedUrls = batch.items.map(() => null);
  await interaction.editReply(batchPreviewPayload(batch, await batchBanners(batch, deps)));
}

function authorBatch(deps: AnnouncementDeps, batchId: string, userId: string): AnnouncementBatch | 'expired' | 'not-author' {
  const batch = deps.batches.get(batchId);
  if (!batch) return 'expired';
  return batch.userId === userId ? batch : 'not-author';
}

async function publishBatch(interaction: ButtonInteraction, deps: AnnouncementDeps, batch: AnnouncementBatch): Promise<void> {
  deps.batches.take(batch.id);
  await interaction.deferUpdate();

  const channel = await deps.channel(batch.guildId, batch.channelId).catch(() => null);
  if (!channel?.canPost) {
    deps.batches.restore(batch);
    await interaction.followUp(ephemeral(BATCH_REPLIES.failed('salon introuvable ou droits manquants')));
    return;
  }

  const banners: (PanelFile | null)[] = await batchBanners(batch, deps);
  let bannerDropped = false;
  for (const [index, item] of batch.items.entries()) {
    if (batch.publishedUrls[index]) continue;
    const attached = channel.canAttach ? banners[index] : null;
    bannerDropped ||= Boolean(banners[index] && !attached);
    try {
      const { url } = await channel.send(publicationPayload(item, attached));
      batch.publishedUrls[index] = url;
      await deps.published(item, url).catch(() => undefined);
    } catch (error) {
      deps.batches.restore(batch);
      const published = batch.items.length - remainingCount(batch);
      await interaction.editReply(batchPreviewPayload(batch, banners));
      await interaction.followUp(ephemeral(published ? BATCH_REPLIES.partial(published, batch.items.length, errorReason(error)) : BATCH_REPLIES.failed(errorReason(error))));
      return;
    }
  }

  const urls = batch.publishedUrls.filter((url): url is string => Boolean(url));
  const lines = [BATCH_REPLIES.published(batch.channelId, urls), ...(bannerDropped ? [BATCH_REPLIES.withoutBanner] : [])];
  await interaction.editReply(announcementNotice(lines.join('\n')));
}

export async function handleAnnouncementBatchButton(interaction: ButtonInteraction, deps: AnnouncementDeps): Promise<void> {
  const parsed = parseAnnouncementCustomId(interaction.customId);
  if (parsed?.action !== 'publish-batch' && parsed?.action !== 'cancel-batch') return;
  const batch = authorBatch(deps, parsed.draftId, interaction.user.id);
  if (typeof batch === 'string') {
    await interaction.reply(ephemeral(batch === 'expired' ? ANNOUNCEMENT_REPLIES.expired : ANNOUNCEMENT_REPLIES.notAuthor));
    return;
  }

  if (parsed.action === 'cancel-batch') {
    deps.batches.delete(batch.id);
    const partial = remainingCount(batch) < batch.items.length;
    await interaction.update(announcementNotice(partial ? BATCH_REPLIES.cancelledAfterPartial : BATCH_REPLIES.cancelled));
    return;
  }
  await publishBatch(interaction, deps, batch);
}
