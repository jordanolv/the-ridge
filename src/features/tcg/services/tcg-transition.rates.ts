import { TCG_PH_TIERS, type TcgConversionRates, type TcgPeakHuntersTier } from '../tcg.types';

export interface PeakHuntersShopPrices {
  packPrices: Record<TcgPeakHuntersTier, number>;
  packCards: Record<TcgPeakHuntersTier, number>;
  fragmentsPerCard: number;
}

export interface ConvertibleStock {
  packs: Record<TcgPeakHuntersTier, number>;
  tickets: Record<TcgPeakHuntersTier, number>;
  fragments: number;
}

export const byTier = (value: (tier: TcgPeakHuntersTier) => number) =>
  Object.fromEntries(TCG_PH_TIERS.map(tier => [tier, value(tier)])) as Record<TcgPeakHuntersTier, number>;

export function tcgConversionRates({ packPrices, packCards, fragmentsPerCard }: PeakHuntersShopPrices): TcgConversionRates {
  const cardValue = Math.floor(packPrices.sentier / packCards.sentier);
  return {
    packs: byTier(tier => packPrices[tier]),
    tickets: byTier(tier => Math.max(cardValue, packPrices[tier] - (packCards[tier] - 1) * cardValue)),
    cardValue,
    fragmentsPerCard,
  };
}

export const fragmentsMoney = (fragments: number, rates: TcgConversionRates): number =>
  rates.fragmentsPerCard > 0 ? Math.floor((fragments * rates.cardValue) / rates.fragmentsPerCard) : 0;

export function conversionMoney(stock: ConvertibleStock, rates: TcgConversionRates): number {
  return TCG_PH_TIERS.reduce(
    (total, tier) => total + stock.packs[tier] * rates.packs[tier] + stock.tickets[tier] * rates.tickets[tier],
    fragmentsMoney(stock.fragments, rates),
  );
}
