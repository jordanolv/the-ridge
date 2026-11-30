import { ButtonBuilder, ButtonInteraction, ButtonStyle, MessageFlags } from 'discord.js';
import { PayrollConfigRepository } from '../repositories/payroll-config.repository';
import { PayslipRepository } from '../repositories/payslip.repository';
import { buildPayslipView } from '../services/payslip-view';

export const PAYSLIP_BUTTON_ID = 'payroll:payslip';

export function payslipButton(): ButtonBuilder {
  return new ButtonBuilder()
    .setCustomId(PAYSLIP_BUTTON_ID)
    .setLabel('Mon salaire')
    .setEmoji('💰')
    .setStyle(ButtonStyle.Secondary);
}

/**
 * Le bouton est partagé par tout le salon : la fiche est cherchée d'après celui qui clique,
 * jamais d'après le message, et la réponse reste éphémère.
 */
export async function handlePayslipButton(interaction: ButtonInteraction): Promise<void> {
  const [slip, config] = await Promise.all([
    PayslipRepository.findLatest(interaction.user.id),
    PayrollConfigRepository.getOrCreate(),
  ]);

  await interaction.reply({
    components: [buildPayslipView(slip, config.qualificationThreshold)],
    flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
  });
}
