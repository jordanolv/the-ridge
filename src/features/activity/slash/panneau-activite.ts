import {
  ChannelType,
  ChatInputCommandInteraction,
  DiscordAPIError,
  InteractionContextType,
  MessageFlags,
  PermissionFlagsBits,
  RESTJSONErrorCodes,
  SlashCommandBuilder,
} from 'discord.js';
import { activityPanels, UnsupportedPanelChannelError } from '../services/activity-panel.runtime';

const PANEL_CHANNEL_TYPES = [ChannelType.GuildText, ChannelType.GuildVoice] as const;
const PERMISSION_CODES = new Set<number>([RESTJSONErrorCodes.MissingAccess, RESTJSONErrorCodes.MissingPermissions]);

function failureMessage(error: unknown, channelId: string): string {
  if (error instanceof UnsupportedPanelChannelError) return `Je ne peux pas publier dans <#${channelId}> : choisis un salon textuel ou vocal.`;
  if (error instanceof DiscordAPIError && PERMISSION_CODES.has(Number(error.code))) {
    return `Il me manque les permissions *Voir le salon* et *Envoyer des messages* dans <#${channelId}>.`;
  }
  throw error;
}

export default {
  data: new SlashCommandBuilder()
    .setName('panneau-activite')
    .setDescription('Panneau de boutons qui ouvrent le camp de base sur une page précise')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setContexts(InteractionContextType.Guild)
    .addSubcommand(sub =>
      sub
        .setName('publier')
        .setDescription('Publie le panneau dans un salon, ou le met à jour s’il y est déjà')
        .addChannelOption(option => option.setName('salon').setDescription('Par défaut : ce salon').addChannelTypes(...PANEL_CHANNEL_TYPES)),
    )
    .addSubcommand(sub =>
      sub
        .setName('retirer')
        .setDescription('Supprime le panneau d’un salon')
        .addChannelOption(option => option.setName('salon').setDescription('Par défaut : ce salon').addChannelTypes(...PANEL_CHANNEL_TYPES)),
    ),

  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.inGuild()) return;
    const channelId = interaction.options.getChannel('salon')?.id ?? interaction.channelId;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const panels = activityPanels(interaction.client);

    try {
      if (interaction.options.getSubcommand() === 'retirer') {
        const removed = await panels.remove(channelId);
        await interaction.editReply(removed ? `Panneau retiré de <#${channelId}>.` : `Aucun panneau dans <#${channelId}>.`);
        return;
      }
      const outcome = await panels.publish(interaction.guildId, channelId);
      await interaction.editReply(outcome === 'updated' ? `Panneau mis à jour dans <#${channelId}>.` : `Panneau publié dans <#${channelId}>.`);
    } catch (error) {
      await interaction.editReply(failureMessage(error, channelId));
    }
  },
};
