import { isTcgTradeable, tcgRarityRank, type TcgAlbumCard, type TcgRarity } from './tcg.types';

export type TcgSelectableCard = Pick<TcgAlbumCard, 'id' | 'rarity' | 'count' | 'tradeable' | 'spare'>;

export interface TcgRecyclePreview {
  cardIds: string[];
  cards: number;
  fragments: number;
}

export function previewRecycle(selected: readonly TcgSelectableCard[], values: Record<TcgRarity, number>): TcgRecyclePreview {
  const recyclable = selected.filter(card => card.spare > 0);
  const cards = recyclable.reduce((total, card) => total + card.spare, 0);
  const gained = recyclable.reduce((total, card) => total + card.spare * values[card.rarity], 0);
  return { cardIds: recyclable.map(card => card.id), cards, fragments: gained };
}

export type TcgTradeBalance = 'empty' | 'uneven' | 'too-many' | 'untradeable' | 'unequal' | 'equivalent';

export function tradeBalance(offered: readonly TcgRarity[], requested: readonly TcgRarity[], tolerance: number, maxCards: number): TcgTradeBalance {
  if (offered.length === 0 && requested.length === 0) return 'empty';
  if (offered.length > maxCards || requested.length > maxCards) return 'too-many';
  if ([...offered, ...requested].some(rarity => !isTcgTradeable(rarity))) return 'untradeable';
  if (offered.length !== requested.length) return 'uneven';
  const ranks = (side: readonly TcgRarity[]) => side.map(tcgRarityRank).sort((a, b) => a - b);
  const [given, wanted] = [ranks(offered), ranks(requested)];
  return given.every((rank, index) => Math.abs(rank - wanted[index]) <= tolerance) ? 'equivalent' : 'unequal';
}

export const TCG_MAX_RECYCLE_SELECTION = 500;

export function parseRecycleSelection(body: unknown, isCardId: (value: unknown) => boolean): string[] | null | undefined {
  const cardIds = (body as { cardIds?: unknown } | null | undefined)?.cardIds;
  if (cardIds === undefined) return null;
  const valid = Array.isArray(cardIds) && cardIds.length >= 1 && cardIds.length <= TCG_MAX_RECYCLE_SELECTION && cardIds.every(isCardId);
  return valid ? (cardIds as string[]) : undefined;
}

export function tradeableSelection(selected: readonly TcgSelectableCard[]): string[] {
  return selected.filter(card => card.tradeable > 0).map(card => card.id);
}
