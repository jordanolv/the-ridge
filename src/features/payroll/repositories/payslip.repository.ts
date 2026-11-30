import PayslipModel, { PayslipRecord } from '../models/payslip.model';

export class PayslipRepository {
  static async record(slip: Omit<PayslipRecord, 'paidAt'>): Promise<void> {
    await PayslipModel.create(slip);
  }

  static async findLatest(userId: string): Promise<PayslipRecord | null> {
    return PayslipModel.findOne({ userId }).sort({ paidAt: -1 }).lean<PayslipRecord>();
  }
}
