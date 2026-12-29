import { ChatInputCommandInteraction, InteractionContextType, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { getOwnerDiscordId } from '../../../shared/config/branding';
import { publishPhotoCall } from '../services/photo-call';

export default {
  data: new SlashCommandBuilder()
    .setName('annonce-photos')
    .setDescription('Publie ici l’appel aux portraits pour les cartes TCG (propriétaire du bot seulement)')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .setContexts(InteractionContextType.Guild),

  async execute(interaction: ChatInputCommandInteraction) {
    await publishPhotoCall(interaction, { ownerId: getOwnerDiscordId });
  },
};
