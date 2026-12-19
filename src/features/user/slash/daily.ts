import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder, MessageFlags } from 'discord.js';
import { isSilentDiscordError } from '../../../shared/utils/discord-errors';
import { BotClient } from '../../../bot/client';
import { rc } from '../../../shared/economy/currency';
import { DailyService } from '../services/daily.service';

export default {
  data: new SlashCommandBuilder()
    .setName('daily')
    .setDescription('Réclamez votre récompense quotidienne'),

  async execute(interaction: ChatInputCommandInteraction, _client: BotClient) {
    try {
      await interaction.deferReply();

      const result = await DailyService.claim(interaction.user.id, interaction.user.displayName);

      if ('reason' in result) {
        if (result.reason === 'no-account') {
          await interaction.editReply({
            content: '❌ Utilisateur non trouvé dans la base de données.',
          });
          return;
        }
        const nextTimestamp = Math.floor((result.status.nextAvailableAt ?? Date.now()) / 1000);
        await interaction.editReply({
          content: `⏰ Vous avez déjà réclamé votre récompense quotidienne aujourd'hui !\nRevenez <t:${nextTimestamp}:R>.`,
        });
        return;
      }

      const fields = [
        {
          name: '💰 Argent',
          value: `+${result.money} ${rc()}`,
          inline: true,
        },
        {
          name: '⭐ Expérience',
          value: `+${result.xp} XP`,
          inline: true,
        },
      ];

      if (result.expeditions.count > 0) {
        fields.push({
          name: '🗺️ Expéditions',
          value: `+${result.expeditions.count} expédition${result.expeditions.count > 1 ? 's' : ''} ${result.expeditions.summary}`,
          inline: true,
        });
      }

      if (result.mountain) {
        const { rarityEmoji, rarityLabel, mountainLabel, isDuplicate, fragmentsGained, expeditionsAwarded, expeditionsSummary } = result.mountain;
        let mountainValue = isDuplicate
          ? `${rarityEmoji} **${mountainLabel}** — ${rarityLabel}\n🔁 Déjà possédée → +${fragmentsGained} fragment${fragmentsGained > 1 ? 's' : ''} 🧩`
          : `${rarityEmoji} **${mountainLabel}** — ${rarityLabel}\n✅ Nouvelle montagne débloquée !`;
        if (expeditionsAwarded > 0) {
          mountainValue += `\n→ +${expeditionsAwarded} expédition${expeditionsAwarded > 1 ? 's' : ''} ${expeditionsSummary}`;
        }
        fields.push({
          name: '⛰️ Montagne',
          value: mountainValue,
          inline: false,
        });
      }

      const embed = new EmbedBuilder()
        .setColor('#4CAF50')
        .setTitle('🎁 Récompense Quotidienne')
        .setDescription(result.story ?? 'Vous avez réclamé votre récompense quotidienne !')
        .addFields(...fields)
        .setFooter({
          text: 'Revenez demain pour plus de récompenses !',
          iconURL: interaction.user.displayAvatarURL(),
        })
        .setTimestamp();

      if (result.mountain) embed.setImage(result.mountain.image);

      await interaction.editReply({
        embeds: [embed],
      });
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
