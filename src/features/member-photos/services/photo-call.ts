import {
  ActionRowBuilder,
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
import { MEMBER_PHOTO_FORMATS, MEMBER_PHOTO_MAX_BYTES, MEMBER_PHOTO_SLOTS, MEMBER_PHOTOS_MIN_FOR_REVIEW } from '../member-photos.types';

export const PHOTO_CALL_BUTTON_LABEL = 'Upload photo';
export const PHOTO_CALL_BUTTON_ID = activityLaunchButtonId('photos');

const ACCENT = 0x4db2f0;
const PUBLISHABLE_CHANNELS = new Set<ChannelType>([ChannelType.GuildText, ChannelType.GuildVoice]);
const REQUIRED_PERMISSIONS = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks];
const PERMISSION_CODES = new Set<number>([RESTJSONErrorCodes.MissingAccess, RESTJSONErrorCodes.MissingPermissions]);

export const PHOTO_CALL_REPLIES = {
  refused: 'Cette commande est réservée au propriétaire du bot.',
  unsupportedChannel: 'Lance la commande dans un salon textuel ou vocal : le bouton ne peut pas ouvrir l’Activity dans un fil.',
  missingPermission: 'Il me manque *Voir le salon*, *Envoyer des messages* ou *Intégrer des liens* dans ce salon.',
  published: 'Annonce publiée dans ce salon, sans mention.',
};

const formatList = (items: readonly string[]) => `${items.slice(0, -1).join(', ')} ou ${items[items.length - 1]}`;

export function photoCallMessage(ownerId: string): MessageCreateOptions {
  const embed = new EmbedBuilder()
    .setColor(ACCENT)
    .setTitle('📸 Ta tête sur une carte TCG ?')
    .setDescription(
      `Les futures cartes TCG du serveur pourront être à l’image des membres. Envoie **${MEMBER_PHOTOS_MIN_FOR_REVIEW} à ${MEMBER_PHOTO_SLOTS} portraits** de toi avec le bouton **${PHOTO_CALL_BUTTON_LABEL}** : la page *Mes photos* s’ouvre dans l’Activity, sur ton propre compte.`,
    )
    .addFields(
      {
        name: 'Les bonnes photos',
        value: [
          '• Une seule personne par photo, toi, visage bien visible',
          '• Nette, bien éclairée, sans filtre',
          `• ${formatList(MEMBER_PHOTO_FORMATS)}, ${MEMBER_PHOTO_MAX_BYTES / (1024 * 1024)} Mo max`,
        ].join('\n'),
      },
      {
        name: 'Confidentialité',
        value: `Tes photos restent privées : seuls toi et <@${ownerId}> les voyez, pour les valider. Rien n’est publié sur Discord, et tu peux tout supprimer à tout moment depuis *Mes photos*.`,
      },
    );

  const button = new ButtonBuilder().setCustomId(PHOTO_CALL_BUTTON_ID).setLabel(PHOTO_CALL_BUTTON_LABEL).setStyle(ButtonStyle.Primary);

  return {
    embeds: [embed],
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
    await channel.send(photoCallMessage(ownerId));
  } catch (error) {
    if (!isPermissionError(error)) throw error;
    await interaction.editReply(PHOTO_CALL_REPLIES.missingPermission);
    return;
  }
  await interaction.editReply(PHOTO_CALL_REPLIES.published);
}
