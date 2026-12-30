import { SlashCommandBuilder, ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { isSilentDiscordError } from '../../../shared/utils/discord-errors';
import { BotClient } from '../../../bot/client';
import { discordFiles } from '../../../shared/discord/banners';
import { announcedDailyStreakMilestones } from '../../../shared/refuge/refuge-highlights.gateway';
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

      const [result, milestones] = await Promise.all([
        DailyService.claim(interaction.user.id, interaction.user.displayName),
        announcedDailyStreakMilestones(interaction.guildId),
      ]);
      if ('reason' in result) {
        await interaction.deleteReply().catch(() => {});
        await interaction.followUp({ components: [dailyRefusalCard(result)], flags: CARD_FLAGS | MessageFlags.Ephemeral });
        return;
      }
      const nextMilestone = nextStreakMilestone(milestones, result.status.streak);
      const card = dailyRewardCard(result, nextMilestone);
      await interaction
        .editReply({ components: [card.container], files: discordFiles(card.files), flags: CARD_FLAGS })
        .catch(() => interaction.editReply({ components: [dailyRewardCard(result, nextMilestone, null).container], flags: CARD_FLAGS }));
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
