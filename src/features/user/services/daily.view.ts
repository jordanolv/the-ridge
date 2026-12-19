import { EmbedBuilder } from 'discord.js';
import { rc } from '../../../shared/economy/currency';
import type { DailyClaimOutcome, DailyClaimRejection } from './daily.service';

const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? 's' : ''}`;

export function dailyRefusalMessage(rejection: DailyClaimRejection): string {
  if (rejection.reason === 'no-account') return '❌ Utilisateur non trouvé dans la base de données.';
  const nextTimestamp = Math.floor((rejection.status.nextAvailableAt ?? Date.now()) / 1000);
  return `⏰ Vous avez déjà réclamé votre récompense quotidienne aujourd'hui !\nRevenez <t:${nextTimestamp}:R>.`;
}

function mountainField(mountain: NonNullable<DailyClaimOutcome['mountain']>): string {
  const { rarityEmoji, rarityLabel, mountainLabel, isDuplicate, fragmentsGained, expeditionsAwarded, expeditionsSummary } = mountain;
  const lines = [
    `${rarityEmoji} **${mountainLabel}** — ${rarityLabel}`,
    isDuplicate ? `🔁 Déjà possédée → +${plural(fragmentsGained, 'fragment')} 🧩` : '✅ Nouvelle montagne débloquée !',
  ];
  if (expeditionsAwarded > 0) lines.push(`→ +${plural(expeditionsAwarded, 'expédition')} ${expeditionsSummary}`);
  return lines.join('\n');
}

export function dailyRewardEmbed(result: DailyClaimOutcome, footerIconURL: string): EmbedBuilder {
  const fields = [
    { name: '💰 Argent', value: `+${result.money} ${rc()}`, inline: true },
    { name: '⭐ Expérience', value: `+${result.xp} XP`, inline: true },
  ];
  if (result.expeditions.count > 0) {
    fields.push({ name: '🗺️ Expéditions', value: `+${plural(result.expeditions.count, 'expédition')} ${result.expeditions.summary}`, inline: true });
  }
  if (result.mountain) fields.push({ name: '⛰️ Montagne', value: mountainField(result.mountain), inline: false });

  const embed = new EmbedBuilder()
    .setColor('#4CAF50')
    .setTitle('🎁 Récompense Quotidienne')
    .setDescription(result.story ?? 'Vous avez réclamé votre récompense quotidienne !')
    .addFields(...fields)
    .setFooter({ text: 'Revenez demain pour plus de récompenses !', iconURL: footerIconURL })
    .setTimestamp();
  if (result.mountain) embed.setImage(result.mountain.image);
  return embed;
}
