import { TcgCatalogRepository } from '../../features/tcg/repositories/tcg-catalog.repository';
import { TcgInventoryRepository } from '../../features/tcg/repositories/tcg-inventory.repository';
import { tcgRewards } from '../../features/tcg/services/tcg-rewards.runtime';
import { tcgShopRates } from '../../features/tcg/services/tcg-shop-rates';
import { byTier, conversionMoney } from '../../features/tcg/services/tcg-transition.rates';
import { TCG_SWITCH_CACHE_MS, type TcgPeakHuntersTier } from '../../features/tcg/tcg.types';
import { getGuildId } from '../guild';

export interface TcgPeakHuntersStock {
  packs?: Partial<Record<TcgPeakHuntersTier, number>>;
  tickets?: Partial<Record<TcgPeakHuntersTier, number>>;
  fragments?: number;
}

export interface TcgExpeditionReward {
  fragments: number;
  boosters: number;
}

let cachedLaunch: { open: boolean; at: number } | null = null;

export const tcgGateway = {
  async peakHuntersRetired(): Promise<boolean> {
    return true;
  },

  async tcgOpen(): Promise<boolean> {
    if (cachedLaunch?.open || (cachedLaunch && Date.now() - cachedLaunch.at < TCG_SWITCH_CACHE_MS)) return cachedLaunch.open;
    const open = (await TcgCatalogRepository.config(getGuildId())).enabled;
    cachedLaunch = { open, at: Date.now() };
    return open;
  },

  /** Fragments (convertis en booster au choix au palier) et boosters au choix, versés une seule fois par reçu, TCG ouvert ou non. */
  async creditExpeditionReward(userId: string, reward: TcgExpeditionReward, receipt: string): Promise<boolean> {
    const guildId = getGuildId();
    const { fragmentsPerBooster } = await TcgCatalogRepository.config(guildId);
    return TcgInventoryRepository.creditRewardOnce(guildId, userId, reward, receipt, fragmentsPerBooster);
  },

  peakHuntersValue(stock: TcgPeakHuntersStock, packCards: Record<TcgPeakHuntersTier, number>, fragmentsPerCard: number): number {
    const rates = tcgShopRates(packCards, fragmentsPerCard);
    return conversionMoney(
      { packs: byTier(tier => stock.packs?.[tier] ?? 0), tickets: byTier(tier => stock.tickets?.[tier] ?? 0), fragments: stock.fragments ?? 0 },
      rates,
    );
  },

  addVoiceFragments: (userId: string, activeSeconds: number) => tcgRewards().addVoiceFragments(getGuildId(), userId, activeSeconds),

  rollGameBooster: (userId: string, receipt?: string) => tcgRewards().rollGameBooster(getGuildId(), userId, receipt),
};
