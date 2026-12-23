import {
  isTcgTradeable,
  tcgRarityRank,
  TCG_TRADE_MAX_CARDS,
  type TcgConfigView,
  type TcgRarity,
  type TcgTradeFailure,
  type TcgTradeGuard,
} from '../tcg.types';

const DAY_MS = 86_400_000;

export interface TcgTradeCard {
  id: string;
  rarity: TcgRarity;
  published: boolean;
}

export interface TcgMemberAges {
  joinedAt: Date | null;
  createdAt: Date;
}

export function copiesOf(cardIds: readonly string[]): Map<string, number> {
  const copies = new Map<string, number>();
  for (const cardId of cardIds) copies.set(cardId, (copies.get(cardId) ?? 0) + 1);
  return copies;
}

export function checkTradeCards(
  offered: readonly string[],
  requested: readonly string[],
  cards: ReadonlyMap<string, TcgTradeCard>,
  tolerance: number,
): TcgTradeFailure | null {
  if (offered.length === 0 || offered.length > TCG_TRADE_MAX_CARDS || offered.length !== requested.length) return 'cards';
  const sides = [offered, requested].map(side => side.map(cardId => cards.get(cardId)));
  if (sides.some(side => side.some(card => !card || !card.published))) return 'cards';
  const [given, wanted] = sides as TcgTradeCard[][];
  if ([...given, ...wanted].some(card => !isTcgTradeable(card.rarity))) return 'untradeable';
  const ranks = (side: TcgTradeCard[]) => side.map(card => tcgRarityRank(card.rarity)).sort((a, b) => a - b);
  const [givenRanks, wantedRanks] = [ranks(given), ranks(wanted)];
  return givenRanks.every((rank, index) => Math.abs(rank - wantedRanks[index]) <= tolerance) ? null : 'unequal';
}

export function tradeGuard(
  proposer: TcgMemberAges | null,
  target: TcgMemberAges | null,
  config: Pick<TcgConfigView, 'tradeMinServerDays' | 'tradeMinAccountDays'>,
  now: number,
): TcgTradeGuard | null {
  if (!proposer) return 'proposer-not-member';
  if (!target) return 'target-not-member';
  const days = (date: Date | null) => (date ? (now - date.getTime()) / DAY_MS : 0);
  if (days(proposer.joinedAt) < config.tradeMinServerDays) return 'proposer-new-member';
  if (days(target.joinedAt) < config.tradeMinServerDays) return 'target-new-member';
  if (days(proposer.createdAt) < config.tradeMinAccountDays) return 'proposer-new-account';
  if (days(target.createdAt) < config.tradeMinAccountDays) return 'target-new-account';
  return null;
}

export function hasCopies(owned: ReadonlyMap<string, number>, reserved: ReadonlyMap<string, number>, needed: ReadonlyMap<string, number>): boolean {
  return [...needed].every(([cardId, count]) => (owned.get(cardId) ?? 0) - (reserved.get(cardId) ?? 0) >= count);
}

export function reservedCopies(trades: readonly { offered: readonly string[] }[]): Map<string, number> {
  return copiesOf(trades.flatMap(trade => trade.offered));
}

export interface TcgTradeRelease {
  tradeId: string;
  toUserId: string;
}

export function reservedExcept(
  trades: readonly { tradeId: string; toUserId: string; status: string; offered: readonly string[] }[],
  release: TcgTradeRelease | null,
): Map<string, number> {
  if (!release) return reservedCopies(trades);
  return reservedCopies(trades.filter(trade => !(trade.tradeId === release.tradeId && trade.toUserId === release.toUserId && trade.status === 'pending')));
}

export function overbooked(owned: ReadonlyMap<string, number>, openOffersInOrder: readonly { tradeId: string; offered: readonly string[] }[], tradeId: string): boolean {
  const used = new Map<string, number>();
  for (const trade of openOffersInOrder) {
    for (const [cardId, count] of copiesOf(trade.offered)) used.set(cardId, (used.get(cardId) ?? 0) + count);
    if (trade.tradeId === tradeId) return [...copiesOf(trade.offered).keys()].some(cardId => (used.get(cardId) ?? 0) > (owned.get(cardId) ?? 0));
  }
  return false;
}
