import { prop, getModelForClass, index, DocumentType } from '@typegoose/typegoose';

@index({ weekKey: 1, userId: 1 }, { unique: true })
@index({ userId: 1, paidAt: -1 })
export class PayslipRecord {
  @prop({ required: true })
  userId!: string;

  /** Semaine ISO du versement (`2026-W49`), la même clé que `payroll_runs`. */
  @prop({ required: true })
  weekKey!: string;

  @prop({ required: true })
  points!: number;

  @prop({ required: true })
  rank!: number;

  @prop({ required: true })
  headcount!: number;

  @prop({ required: true })
  base!: number;

  @prop({ required: true })
  variable!: number;

  @prop({ required: true })
  total!: number;

  @prop({ default: () => new Date() })
  paidAt!: Date;
}

const PayslipModel = getModelForClass(PayslipRecord, {
  schemaOptions: { collection: 'payroll_payslips' },
});

export type IPayslipRecord = DocumentType<PayslipRecord>;
export default PayslipModel;
