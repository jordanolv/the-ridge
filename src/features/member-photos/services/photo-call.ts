import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  DiscordAPIError,
  EmbedBuilder,
  MessageFlags,
  PermissionFlagsBits,
  RESTJSONErrorCodes,
  type ChatInputCommandInteraction,
  type MessageCreateOptions,
} from 'discord.js';
import { activityLaunchButtonId } from '../../../shared/activity/launch-button';
import { LogService } from '../../../shared/logs/logs.service';
import { MEMBER_PHOTO_FORMATS, MEMBER_PHOTO_MAX_BYTES, MEMBER_PHOTO_SLOTS, MEMBER_PHOTOS_MIN_FOR_REVIEW } from '../member-photos.types';

export const PHOTO_CALL_BUTTON_LABEL = 'Upload photo';
export const PHOTO_CALL_BUTTON_EMOJI = '📸';
export const PHOTO_CALL_BUTTON_ID = activityLaunchButtonId('photos');
export const PHOTO_CALL_BANNER_NAME = 'annonce-photos.jpg';

const ACCENT = 0x4db2f0;
const PUBLISHABLE_CHANNELS = new Set<ChannelType>([ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildVoice]);
const REQUIRED_PERMISSIONS = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks];
const PERMISSION_CODES = new Set<number>([RESTJSONErrorCodes.MissingAccess, RESTJSONErrorCodes.MissingPermissions]);

export const PHOTO_CALL_REPLIES = {
  refused: 'Cette commande est réservée au propriétaire du bot.',
  unsupportedChannel: 'Lance la commande dans un salon textuel, d’annonces ou vocal : le bouton ne peut pas ouvrir l’Activity dans un fil.',
  missingPermission: 'Il me manque *Voir le salon*, *Envoyer des messages* ou *Intégrer des liens* dans ce salon.',
  published: 'Annonce publiée dans ce salon, sans mention.',
};

const formatList = (items: readonly string[]) => `${items.slice(0, -1).join(', ')} ou ${items[items.length - 1]}`;

export const photoCallBannerPath = () => path.join(process.cwd(), 'assets', 'banners', PHOTO_CALL_BANNER_NAME);

let banner: Buffer | null | undefined;

/** Bannière illisible : l'annonce part sans image plutôt que pas du tout. */
export function photoCallBanner(): Buffer | null {
  if (banner === undefined) {
    try {
      banner = readFileSync(photoCallBannerPath());
    } catch (error) {
      banner = null;
      void LogService.warning(`Bannière de /annonce-photos illisible, annonce envoyée sans : ${(error as Error).message}`, {
        feature: 'member-photos',
        title: 'Annonce photos',
      }).catch(() => {});
    }
  }
  return banner;
}

export function photoCallMessage(ownerId: string, bannerData: Buffer | null = null): MessageCreateOptions {
  const embed = new EmbedBuilder()
    .setColor(ACCENT)
    .setAuthor({ name: 'THE RIDGE · SÉRIE 1' })
    .setTitle('✨ Ta carte illustrée dans le Ridge TCG')
    .setDescription(
      `La prochaine grosse mise à jour du bot arrive, et avec elle le **Ridge TCG** : des cartes à collectionner où vos portraits sont **revisités en illustration par IA** dans l’univers alpin du serveur. 🏔️\n\nTu veux ta carte dès la première série ? Clique sur **${PHOTO_CALL_BUTTON_EMOJI} ${PHOTO_CALL_BUTTON_LABEL}** ci-dessous pour envoyer **${MEMBER_PHOTOS_MIN_FOR_REVIEW} à ${MEMBER_PHOTO_SLOTS} portraits** depuis l’Activity.`,
    )
    .addFields(
      {
        name: '📷 Pour un rendu au top',
        value: [
          '• Toi seul(e) sur la photo, visage bien visible',
          '• Nette et bien éclairée, sans filtre',
          '• **Peu importe le décor ou la tenue** : tout est recréé en illustration par l’IA !',
          `• ${formatList(MEMBER_PHOTO_FORMATS)} · ${MEMBER_PHOTO_MAX_BYTES / (1024 * 1024)} Mo max`,
        ].join('\n'),
      },
      {
        name: '🔒 100 % privé',
        value: `Seuls toi et <@${ownerId}> voyez tes photos pour la validation. Rien n’est publié sur Discord et tu peux tout supprimer à tout moment dans *Mon profil → Mes photos*.`,
      },
    )
    .setFooter({ text: 'The Ridge · Collection Série 1' });

  const files = bannerData ? [new AttachmentBuilder(bannerData, { name: PHOTO_CALL_BANNER_NAME })] : [];
  if (bannerData) embed.setImage(`attachment://${PHOTO_CALL_BANNER_NAME}`);

  const button = new ButtonBuilder()
    .setCustomId(PHOTO_CALL_BUTTON_ID)
    .setLabel(PHOTO_CALL_BUTTON_LABEL)
    .setEmoji(PHOTO_CALL_BUTTON_EMOJI)
    .setStyle(ButtonStyle.Primary);

  return {
    embeds: [embed],
    files,
    components: [new ActionRowBuilder<ButtonBuilder>().addComponents(button)],
    allowedMentions: { parse: [] },
  };
}

export interface PhotoCallDeps {
  ownerId: () => string | undefined;
}

const isPermissionError = (error: unknown) => error instanceof DiscordAPIError && PERMISSION_CODES.has(Number(error.code));

export async function publishPhotoCall(interaction: ChatInputCommandInteraction, deps: PhotoCallDeps): Promise<void> {
  const ownerId = deps.ownerId();
  if (!ownerId || interaction.user.id !== ownerId || !interaction.inGuild()) {
    await interaction.reply({ content: PHOTO_CALL_REPLIES.refused, flags: MessageFlags.Ephemeral });
    return;
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const channel = interaction.channel ?? (await interaction.client.channels.fetch(interaction.channelId).catch(() => null));
  if (!channel || !PUBLISHABLE_CHANNELS.has(channel.type) || !channel.isSendable()) {
    await interaction.editReply(PHOTO_CALL_REPLIES.unsupportedChannel);
    return;
  }
  if (!interaction.appPermissions.has(REQUIRED_PERMISSIONS)) {
    await interaction.editReply(PHOTO_CALL_REPLIES.missingPermission);
    return;
  }

  try {
    const withBanner = interaction.appPermissions.has(PermissionFlagsBits.AttachFiles);
    await channel.send(photoCallMessage(ownerId, withBanner ? photoCallBanner() : null));
  } catch (error) {
    if (!isPermissionError(error)) throw error;
    await interaction.editReply(PHOTO_CALL_REPLIES.missingPermission);
    return;
  }
  await interaction.editReply(PHOTO_CALL_REPLIES.published);
}
