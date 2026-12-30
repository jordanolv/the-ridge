import { findItem } from '../../../shared/shop';
import type { TcgConversionRates, TcgPeakHuntersTier } from '../tcg.types';
import { byTier, tcgConversionRates } from './tcg-transition.rates';

function packPrice(tier: TcgPeakHuntersTier): number {
  const price = findItem(`pack-${tier}`)?.price;
  if (!price) throw new Error(`prix du pack ${tier} introuvable dans la boutique`);
  return price;
}

export const tcgShopRates = (packCards: Record<TcgPeakHuntersTier, number>, fragmentsPerCard: number): TcgConversionRates =>
  tcgConversionRates({ packPrices: byTier(packPrice), packCards, fragmentsPerCard });
