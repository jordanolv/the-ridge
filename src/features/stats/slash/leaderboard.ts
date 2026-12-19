import { SlashCommandBuilder, ChatInputCommandInteraction, ButtonInteraction, MessageFlags } from 'discord.js';
import { BotClient } from '../../../bot/client';
import { buildLeaderboardContainer, type LeaderboardType } from '../services/leaderboard.view';

export default {
  data: new SlashCommandBuilder()
    .setName('leaderboard')
    .setDescription('Affiche les classements du serveur'),

  async execute(interaction: ChatInputCommandInteraction, client: BotClient) {
    await interaction.deferReply();
    const container = await buildLeaderboardContainer(interaction.user, client, 'messages');
    await interaction.editReply({ components: [container], flags: MessageFlags.IsComponentsV2 });
  },

  async handleButtonInteraction(interaction: ButtonInteraction, client: BotClient) {
    const type = interaction.customId.replace('leaderboard_', '') as LeaderboardType;
    await interaction.deferUpdate();
    const container = await buildLeaderboardContainer(interaction.user, client, type);
    await interaction.editReply({ components: [container], flags: MessageFlags.IsComponentsV2 });
  },
};
