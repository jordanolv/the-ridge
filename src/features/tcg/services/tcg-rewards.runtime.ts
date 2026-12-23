import { randomInt } from 'node:crypto';
import { parisWeekKey } from '../../../shared/time/week-key';
import { TcgCatalogRepository } from '../repositories/tcg-catalog.repository';
import { TcgInventoryRepository } from '../repositories/tcg-inventory.repository';
import { tcgReservedCards } from '../repositories/tcg-trade.repository';
import { TcgRewardsService } from './tcg-rewards.service';

async function ownedRarities(guildId: string, userId: string) {
  const { cards } = await TcgInventoryRepository.snapshot(guildId, userId);
  const views = await TcgCatalogRepository.cardsByIds(guildId, cards.map(card => card.cardId));
  return new Map(views.map(card => [card.id, card.rarity]));
}

let rewards: TcgRewardsService | null = null;

export function tcgRewards(): TcgRewardsService {
  rewards ??= new TcgRewardsService({
    config: guildId => TcgCatalogRepository.config(guildId),
    creditFreeBoosters: TcgInventoryRepository.creditFreeBoosters,
    addFragments: TcgInventoryRepository.addFragments,
    recycleDuplicates: TcgInventoryRepository.recycleDuplicates,
    ownedRarities,
    reservedCards: tcgReservedCards,
    weekKey: parisWeekKey,
    random: () => randomInt(0, 1_000_000) / 1_000_000,
    now: Date.now,
  });
  return rewards;
}
