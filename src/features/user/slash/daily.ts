import { SlashCommandBuilder, ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { isSilentDiscordError } from '../../../shared/utils/discord-errors';
import { BotClient } from '../../../bot/client';
import { DailyService } from '../services/daily.service';
import { dailyRefusalMessage, dailyRewardEmbed } from '../services/daily.view';

export default {
  data: new SlashCommandBuilder()
    .setName('daily')
    .setDescription('Réclamez votre récompense quotidienne'),

  async execute(interaction: ChatInputCommandInteraction, _client: BotClient) {
    try {
      await interaction.deferReply();

      const result = await DailyService.claim(interaction.user.id, interaction.user.displayName);
      if ('reason' in result) {
        await interaction.editReply({ content: dailyRefusalMessage(result) });
        return;
      }
      await interaction.editReply({ embeds: [dailyRewardEmbed(result, interaction.user.displayAvatarURL())] });
    } catch (error) {
      if (isSilentDiscordError(error)) return;
      console.error('Erreur dans la commande /daily:', error);

      if (interaction.replied || interaction.deferred) {
        await interaction.editReply({
          content: "❌ Une erreur est survenue lors de l'exécution de la commande.",
        }).catch(() => {});
      } else {
        await interaction.reply({
          content: "❌ Une erreur est survenue lors de l'exécution de la commande.",
          flags: MessageFlags.Ephemeral,
        }).catch(() => {});
      }
    }
  },
};
