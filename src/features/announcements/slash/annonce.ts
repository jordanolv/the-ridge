import { ChatInputCommandInteraction, InteractionContextType, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { ANNOUNCEMENT_BUTTONS } from '../../../shared/announcements/announcement-buttons';
import { ANNOUNCEMENT_CHANNEL_TYPES, NO_BUTTON, TEMPLATE_BUTTON, startAnnouncement } from '../services/announcement-flow';
import { startAnnouncementBatch } from '../services/announcement-batch';
import { ANNOUNCEMENT_BATCH_ID, ANNOUNCEMENT_TEMPLATE_CHOICES } from '../services/announcement-templates';
import { announcementDeps } from '../services/announcement.runtime';

const BUTTON_CHOICES = [
  { name: 'Celui du modèle', value: TEMPLATE_BUTTON },
  { name: 'Aucun bouton', value: NO_BUTTON },
  ...ANNOUNCEMENT_BUTTONS.map(button => ({ name: `${button.emoji} ${button.label}`, value: button.id })),
];

export default {
  data: new SlashCommandBuilder()
    .setName('annonce')
    .setDescription('Prépare une annonce avec bannière et bouton, aperçu privé avant publication (admin)')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .setContexts(InteractionContextType.Guild)
    .addStringOption(option =>
      option.setName('modele').setDescription('Texte prérempli, ou les 3 annonces d’un coup').setRequired(true).addChoices(...ANNOUNCEMENT_TEMPLATE_CHOICES),
    )
    .addChannelOption(option =>
      option.setName('salon').setDescription('Salon où publier').setRequired(true).addChannelTypes(...ANNOUNCEMENT_CHANNEL_TYPES),
    )
    .addStringOption(option => option.setName('bouton').setDescription('Bouton sous l’annonce').addChoices(...BUTTON_CHOICES))
    .addAttachmentOption(option => option.setName('banniere').setDescription('Image qui remplace la bannière du modèle'))
    .addBooleanOption(option => option.setName('sans_banniere').setDescription('Publier sans aucune bannière')),

  async execute(interaction: ChatInputCommandInteraction) {
    const start = interaction.options.getString('modele', true) === ANNOUNCEMENT_BATCH_ID ? startAnnouncementBatch : startAnnouncement;
    await start(interaction, announcementDeps(interaction.client));
  },
};
