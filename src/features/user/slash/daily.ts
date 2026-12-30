import { SlashCommandBuilder, ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { isSilentDiscordError } from '../../../shared/utils/discord-errors';
import { BotClient } from '../../../bot/client';
import { discordFiles } from '../../../shared/discord/banners';
import { dailyCardContext } from '../../../shared/refuge/refuge-highlights.gateway';
import { DailyService } from '../services/daily.service';
import { dailyRefusalCard, dailyRewardCard, nextStreakMilestone } from '../services/daily.view';

const CARD_FLAGS = MessageFlags.IsComponentsV2;

export default {
  data: new SlashCommandBuilder()
    .setName('daily')
    .setDescription('Récupère ta récompense quotidienne'),

  async execute(interaction: ChatInputCommandInteraction, _client: BotClient) {
    try {
      await interaction.deferReply();

      const [result, context] = await Promise.all([
        DailyService.claim(interaction.user.id, interaction.user.displayName),
        dailyCardContext(interaction.guildId, interaction.channel?.isThread() ?? false),
      ]);
      if ('reason' in result) {
        await interaction.deleteReply().catch(() => {});
        await interaction.followUp({ components: [dailyRefusalCard(result)], flags: CARD_FLAGS | MessageFlags.Ephemeral });
        return;
      }
      const options = { nextMilestone: nextStreakMilestone(context.streakMilestones, result.status.streak), buttons: context.buttons };
      const card = dailyRewardCard(result, options);
      await interaction
        .editReply({ components: [card.container], files: discordFiles(card.files), flags: CARD_FLAGS })
        .catch(() => interaction.editReply({ components: [dailyRewardCard(result, { ...options, banner: null }).container], flags: CARD_FLAGS }));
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
