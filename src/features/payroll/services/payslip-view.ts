import { ContainerBuilder, SeparatorBuilder, TextDisplayBuilder } from 'discord.js';
import { rc } from '../../../shared/economy/currency';
import { PARIS_TZ } from '../../../shared/time/day-split';
import { PayslipRecord } from '../models/payslip.model';

const ACCENT_COLOR = 0xf1c40f;
const MUTED_COLOR = 0x95a5a6;
const fmt = (n: number) => n.toLocaleString('fr-FR');
const ordinal = (n: number) => (n === 1 ? '1ᵉʳ' : `${n}ᵉ`);
const fmtDay = (d: Date) =>
  d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: PARIS_TZ });

export function buildPayslipView(slip: PayslipRecord | null, qualificationThreshold: number): ContainerBuilder {
  if (!slip) {
    return new ContainerBuilder()
      .setAccentColor(MUTED_COLOR)
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(
        [
          `# ${rc()} Pas encore de salaire`,
          `La paie tombe chaque lundi pour ceux qui ont cumulé au moins **${fmt(qualificationThreshold)}** points d'activité dans la semaine.`,
          '-# Voc et messages comptent',
        ].join('\n'),
      ));
  }

  const plural = slip.headcount > 1 ? 's' : '';
  return new ContainerBuilder()
    .setAccentColor(ACCENT_COLOR)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      `# ${rc()} Ton dernier salaire\n-# Versé le ${fmtDay(slip.paidAt)} · ${fmt(slip.points)} points d'activité · ${ordinal(slip.rank)} sur ${slip.headcount} qualifié${plural}`,
    ))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      [
        `Base fixe — **${fmt(slip.base)}** ${rc()}`,
        `Part d'activité — **${fmt(slip.variable)}** ${rc()}`,
        '',
        `## **${fmt(slip.total)}** ${rc()} versés`,
        '-# Voc et messages comptent · la paie tombe chaque lundi',
      ].join('\n'),
    ));
}
