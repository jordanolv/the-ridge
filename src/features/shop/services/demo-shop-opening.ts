export interface BalanceHolder {
  discordId: string;
  money: number;
  mintReceipts: readonly string[];
}

export const DEMO_SEED_RECEIPT_PREFIX = 'seed:tcg-demo:';

export const demoSeedReceipt = (discordId: string) => `${DEMO_SEED_RECEIPT_PREFIX}${discordId}`;

export function unseededBalances(holders: readonly BalanceHolder[]): BalanceHolder[] {
  return holders.filter(holder => holder.money > 0 && !holder.mintReceipts.includes(demoSeedReceipt(holder.discordId)));
}
