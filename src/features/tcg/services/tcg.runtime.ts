import type { Client } from 'discord.js';
import { ensurePlayerAccount, mintOnce } from '../../../shared/economy/wallet';
import { LogService } from '../../../shared/logs/logs.service';
import { peakHuntersGateway } from '../../../shared/peak-hunters';
import { TcgAssetRepository } from '../repositories/tcg-asset.repository';
import { TcgCatalogRepository } from '../repositories/tcg-catalog.repository';
import { TcgInventoryRepository } from '../repositories/tcg-inventory.repository';
import { TcgStyleRepository } from '../repositories/tcg-style.repository';
import { TCG_SWITCH_CACHE_MS, type TcgTransitionResult } from '../tcg.types';
import { TcgCatalogService } from './tcg-catalog.service';
import { tcgShopRates } from './tcg-shop-rates';
import { byTier } from './tcg-transition.rates';
import { TcgTransitionService } from './tcg-transition.service';

export const TCG_LOG = { feature: 'tcg', title: '🃏 TCG' };

export const peakHuntersShopRates = () =>
  tcgShopRates(
    byTier(tier => peakHuntersGateway.tierMeta(tier).cards),
    peakHuntersGateway.fragmentsPerExpedition(),
  );

async function logTransition(result: TcgTransitionResult): Promise<void> {
  const summary = `${result.processed} membre(s) converti(s), ${result.moneyMinted} de monnaie, ${result.boostersCredited} booster(s) de transition`;
  if (result.failures.length === 0) {
    await LogService.success(`Bascule Peak Hunters → TCG terminée : ${summary}.`, TCG_LOG);
    return;
  }
  const failed = result.failures.map(failure => `<@${failure.userId}> (${failure.error})`).join(', ');
  await LogService.warning(`Bascule Peak Hunters → TCG incomplète, TCG non activé : ${summary}. À relancer pour ${failed}.`, TCG_LOG);
}

let catalog: TcgCatalogService | null = null;

export function tcgCatalog(): TcgCatalogService {
  catalog ??= new TcgCatalogService({ catalog: TcgCatalogRepository, assets: TcgAssetRepository, styles: TcgStyleRepository });
  return catalog;
}

let transition: TcgTransitionService | null = null;

export function tcgTransition(client: Client): TcgTransitionService {
  transition ??= new TcgTransitionService({
    config: { get: guildId => TcgCatalogRepository.config(guildId), markEnabled: TcgCatalogRepository.markEnabled, markStarted: TcgCatalogRepository.markStarted },
    waitForPeakHuntersCutoff: () => new Promise(resolve => setTimeout(resolve, TCG_SWITCH_CACHE_MS + 1_000)),
    playable: TcgCatalogRepository.playable,
    rates: peakHuntersShopRates,
    stocks: {
      list: receipt => peakHuntersGateway.memberStocks(receipt),
      convertOnce: (userId, receipt) => peakHuntersGateway.convertStocksOnce(userId, receipt),
    },
    mintOnce: async (userId, amount, reason, receipt) => {
      const user = await client.users.fetch(userId).catch(() => null);
      await ensurePlayerAccount({ id: userId, username: user?.username ?? userId });
      await mintOnce(userId, amount, reason, receipt, TCG_LOG.feature);
    },
    creditTransitionBooster: TcgInventoryRepository.creditTransitionBooster,
    log: logTransition,
    now: () => new Date(),
  });
  return transition;
}

export const readTcgAsset = TcgAssetRepository.read;
