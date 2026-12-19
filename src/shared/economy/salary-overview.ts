import { PayrollConfigRepository } from '../../features/payroll/repositories/payroll-config.repository';
import { PayslipRepository } from '../../features/payroll/repositories/payslip.repository';
import type { PayslipRecord } from '../../features/payroll/models/payslip.model';
import { estimateWeeklySalary, type SalaryEstimate } from './salary-estimate';

export interface SalaryOverview {
  lastPayslip: PayslipRecord | null;
  /** `null` quand la paie n'est pas activée. */
  threshold: number | null;
  estimate: SalaryEstimate | null;
}

/** Ce que montre le bouton « Mon salaire », plus l'estimation de la semaine en cours. */
export async function salaryOverview(userId: string): Promise<SalaryOverview> {
  const [lastPayslip, config, estimate] = await Promise.all([
    PayslipRepository.findLatest(userId),
    PayrollConfigRepository.get(),
    estimateWeeklySalary(userId),
  ]);
  return { lastPayslip, threshold: config?.enabled ? config.qualificationThreshold : null, estimate };
}
