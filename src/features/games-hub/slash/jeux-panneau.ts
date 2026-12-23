import { ChannelType, ChatInputCommandInteraction, InteractionContextType, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import type { PanelOutcome } from '../services/games-hub-panel.service';
import { describeCleanup, describeGamesHubError, gamesHubConfig, gamesHubPanels } from '../services/games-hub.runtime';

const HUB_CHANNEL_TYPES = [ChannelType.GuildText, ChannelType.GuildAnnouncement] as const;

const PUBLISHED: Record<PanelOutcome, string> = {
  created: 'Panneau des jeux publié dans',
  updated: 'Panneau des jeux mis à jour dans',
  moved: 'Panneau des jeux déplacé dans',
};

export default {
  data: new SlashCommandBuilder()
    .setName('jeux-panneau')
    .setDescription('Salon unique des jeux : panneau permanent et nettoyage')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setContexts(InteractionContextType.Guild)
    .addSubcommand(sub =>
      sub
        .setName('publier')
        .setDescription('Publie le panneau des jeux, ou le met à jour en place s’il existe déjà')
        .addChannelOption(option =>
          option
            .setName('salon')
            .setDescription('Devient le salon unique des jeux. Par défaut : celui réglé dans le dashboard, sinon ce salon')
            .addChannelTypes(...HUB_CHANNEL_TYPES),
        ),
    )
    .addSubcommand(sub => sub.setName('nettoyer').setDescription('Vide le salon des jeux maintenant, sans toucher au panneau')),

  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.inGuild()) return;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const { guildId } = interaction;
    const panels = gamesHubPanels(interaction.client);
    const { settings } = await gamesHubConfig.load(guildId);
    let channelId: string | null = settings.channelId;

    try {
      if (interaction.options.getSubcommand() === 'nettoyer') {
        const { cleanup } = await panels.cleanNow(guildId);
        await interaction.editReply(`Salon des jeux nettoyé : ${describeCleanup(cleanup)}`);
        return;
      }
      const here = HUB_CHANNEL_TYPES.includes(interaction.channel?.type as (typeof HUB_CHANNEL_TYPES)[number]) ? interaction.channelId : null;
      channelId = interaction.options.getChannel('salon')?.id ?? settings.channelId ?? here;
      if (!channelId) {
        await interaction.editReply('Choisis un salon textuel avec l’option `salon`, ou lance la commande depuis le salon des jeux.');
        return;
      }
      if (channelId !== settings.channelId) await gamesHubConfig.update(guildId, { channelId });
      const outcome = await panels.publishOrUpdatePanel(guildId);
      await interaction.editReply(`${PUBLISHED[outcome]} <#${channelId}>.`);
    } catch (error) {
      const message = describeGamesHubError(error, channelId);
      if (message === null) throw error;
      await interaction.editReply(message);
    }
  },
};
