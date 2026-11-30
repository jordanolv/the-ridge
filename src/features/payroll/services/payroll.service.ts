import { ButtonBuilder } from 'discord.js';
import { UserService } from '../../user/services/user.service';
import { LogService } from '../../../shared/logs/logs.service';
import { parisWeekKey } from '../../../shared/time/week-key';
import { PayrollConfigRepository } from '../repositories/payroll-config.repository';
import { PayslipRepository } from '../repositories/payslip.repository';
import PayrollRunModel from '../models/payroll-run.model';
import { payslipButton } from '../events/payslip-button';

const LOG_FEATURE = '💰 Paie';

export interface ActivityScore {
  userId: string;
  name?: string;
  points: number;
}

export interface Payslip {
  userId: string;
  points: number;
  share: number;
  base: number;
  variable: number;
  total: number;
}

export interface PayrollParams {
  budgetPerActive: number;
  smicPercent: number;
  qualificationThreshold: number;
}

/**
 * Règles et invariants : voir economy.md §3 et §4.
 * La masse s'indexe sur les seuls qualifiés — jamais sur l'effectif total de la base,
 * sinon un message unique envoyé par des comptes dormants multiplie l'émission.
 */
export function computePayroll(scores: ActivityScore[], params: PayrollParams): Payslip[] {
  const { budgetPerActive, smicPercent, qualificationThreshold } = params;

  const qualified = scores.filter(s => s.points >= qualificationThreshold);
  if (!qualified.length) return [];

  const totalPoints = qualified.reduce((sum, s) => sum + s.points, 0);
  if (totalPoints <= 0) return [];

  const base = Math.round((budgetPerActive * smicPercent) / 100);
  const variablePool = qualified.length * budgetPerActive - qualified.length * base;

  return qualified.map(s => {
    const share = s.points / totalPoints;
    const variable = Math.round(share * variablePool);
    return { userId: s.userId, points: s.points, share, base, variable, total: base + variable };
  });
}

export class PayrollService {
  /**
   * `scores` doit être lu AVANT le reset hebdomadaire des activityPoints (economy.md §4).
   * Le marqueur de semaine est posé avant tout versement : en cas de crash au milieu de
   * la paie, mieux vaut personne payé et un rattrapage manuel que tout le monde payé deux fois.
   */
  static async run(scores: ActivityScore[]): Promise<Payslip[]> {
    const config = await PayrollConfigRepository.get();
    if (!config?.enabled) return [];

    const payslips = computePayroll(scores, config);
    if (!payslips.length) {
      await LogService.info('Aucun qualifié cette semaine, aucune paie versée.', {
        feature: LOG_FEATURE,
        title: '🗓️ Paie hebdomadaire',
      }).catch(() => {});
      return [];
    }

    const weekKey = parisWeekKey(new Date());
    const totalPaid = payslips.reduce((sum, p) => sum + p.total, 0);

    try {
      await PayrollRunModel.create({ weekKey, headcount: payslips.length, totalPaid });
    } catch {
      await LogService.warning(`Paie de la semaine ${weekKey} déjà versée — versement ignoré.`, {
        feature: LOG_FEATURE,
        title: '🗓️ Paie hebdomadaire',
      }).catch(() => {});
      return [];
    }

    for (const [index, slip] of payslips.entries()) {
      await this.pay(slip, weekKey, index + 1, payslips.length)
        .catch(err => console.error(`[Payroll] Versement impossible pour ${slip.userId}:`, err));
    }

    const top3 = payslips
      .slice(0, 3)
      .map((p, i) => `${i + 1}. <@${p.userId}> — **${p.total.toLocaleString('fr-FR')}** 💰`)
      .join('\n');

    await LogService.success(
      `**${payslips.length}** qualifié(s) payé(s) pour **${totalPaid.toLocaleString('fr-FR')}** 💰\n\n**🏆 Top 3**\n${top3}`,
      { feature: LOG_FEATURE, title: `🗓️ Paie ${weekKey}` },
    ).catch(() => {});

    return payslips;
  }

  static async announcementButton(): Promise<ButtonBuilder | null> {
    const config = await PayrollConfigRepository.get();
    return config?.enabled ? payslipButton() : null;
  }

  /** La fiche n'est gardée que si le compte a bien été crédité : c'est elle que relit « Mon salaire ». */
  private static async pay(slip: Payslip, weekKey: string, rank: number, headcount: number): Promise<void> {
    const credited = await UserService.updateUserMoney(slip.userId, slip.total, `Salaire ${weekKey}`, 'mint');
    if (!credited) return;

    const { userId, points, base, variable, total } = slip;
    await PayslipRepository.record({ userId, weekKey, points, rank, headcount, base, variable, total })
      .catch(err => console.error(`[Payroll] Fiche de paie non enregistrée pour ${userId}:`, err));
  }
}
