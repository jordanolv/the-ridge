import {
  TCG_DEFAULT_DUPLICATE_FRAGMENTS,
  TCG_TRADE_MAX_CARDS,
  TCG_TRADE_TTL_MS,
  isTcgTradeable,
  type TcgAlbumView,
  type TcgDisplayCard,
  type TcgPendingTradesView,
  type TcgRecycleView,
  type TcgTradeLogEntry,
  type TcgTradeMember,
  type TcgTradeResult,
  type TcgTradesView,
  type TcgTradeView,
} from '../../../src/features/tcg/tcg.types';
import { sampleAddTcgFragments } from './tcg-player-sample';
import { SAMPLE_TCG_CARDS, SAMPLE_TCG_SET } from './tcg-sample';

export const SAMPLE_TCG_ME: TcgTradeMember = { id: '0', displayName: 'Grimpeur' };
export const SAMPLE_TCG_PARTNER: TcgTradeMember = { id: '2', displayName: 'Emma' };

const TOLERANCE = 1;
const SAMPLE_FRAGMENTS_PER_BOOSTER = 20;

const owned = new Map<string, Map<number, number>>([
  [SAMPLE_TCG_ME.id, new Map([[1, 3], [2, 2], [3, 2], [5, 1], [61, 1]])],
  [SAMPLE_TCG_PARTNER.id, new Map([[1, 1], [2, 1], [3, 1], [4, 1], [5, 2], [6, 1], [7, 1]])],
]);

const byNumber = new Map(SAMPLE_TCG_CARDS.map(card => [card.number, card]));
const byId = new Map(SAMPLE_TCG_CARDS.map(card => [card.id, card]));

const display = (number: number): TcgDisplayCard => ({
  card: byNumber.get(number)!,
  set: { code: SAMPLE_TCG_SET.code, name: SAMPLE_TCG_SET.name, icon: SAMPLE_TCG_SET.icon, printedTotal: SAMPLE_TCG_SET.printedTotal },
  overlay: null,
  css: null,
});

const stamp = (offset: number) => new Date(Date.now() + offset).toISOString();

const trade = (id: number, from: TcgTradeMember, to: TcgTradeMember, offered: number[], requested: number[], patch: Partial<TcgTradeView> = {}): TcgTradeView => ({
  id: String(id).padStart(24, 'a'),
  from,
  to,
  offered: offered.map(display),
  requested: requested.map(display),
  status: 'pending',
  failure: null,
  parentTradeId: null,
  createdAt: stamp(-3_600_000),
  expiresAt: stamp(TCG_TRADE_TTL_MS - 3_600_000),
  resolvedAt: null,
  ...patch,
});

let trades: TcgTradeView[] = [
  trade(1, SAMPLE_TCG_PARTNER, SAMPLE_TCG_ME, [5], [1]),
  trade(2, SAMPLE_TCG_ME, SAMPLE_TCG_PARTNER, [2], [6]),
  trade(3, SAMPLE_TCG_PARTNER, SAMPLE_TCG_ME, [1], [1], { status: 'completed', resolvedAt: stamp(-86_400_000) }),
  trade(4, SAMPLE_TCG_ME, SAMPLE_TCG_PARTNER, [3], [7], { status: 'refused', resolvedAt: stamp(-2 * 86_400_000) }),
];
let nextId = 10;
let completedThisWeek = 1;

const isOpen = (view: TcgTradeView) => view.status === 'pending' || view.status === 'accepting' || view.status === 'failing';

const reservedOf = (memberId: string) => {
  const reserved = new Map<number, number>();
  for (const view of trades.filter(view => isOpen(view) && view.from.id === memberId))
    for (const entry of view.offered) reserved.set(entry.card.number, (reserved.get(entry.card.number) ?? 0) + 1);
  return reserved;
};

export function sampleTcgAlbum(userId?: string): TcgAlbumView {
  const owner = userId && userId !== SAMPLE_TCG_ME.id ? SAMPLE_TCG_PARTNER : SAMPLE_TCG_ME;
  const counts = owned.get(owner.id)!;
  const reserved = reservedOf(owner.id);
  const cards = [...SAMPLE_TCG_CARDS]
    .sort((a, b) => a.number - b.number)
    .map(card => {
      const count = counts.get(card.number) ?? 0;
      const free = Math.max(0, count - (reserved.get(card.number) ?? 0));
      return {
        id: card.id,
        number: card.number,
        rarity: card.rarity,
        count,
        tradeable: isTcgTradeable(card.rarity) ? free : 0,
        spare: Math.max(0, free - 1),
        display: count > 0 ? display(card.number) : null,
      };
    });
  return {
    enabled: true,
    owner: { ...owner, self: owner.id === SAMPLE_TCG_ME.id },
    notice: null,
    trade: { tolerance: TOLERANCE, maxCards: TCG_TRADE_MAX_CARDS },
    recycle: { fragments: { ...TCG_DEFAULT_DUPLICATE_FRAGMENTS }, perBooster: SAMPLE_FRAGMENTS_PER_BOOSTER },
    sets: [
      {
        id: SAMPLE_TCG_SET.id,
        code: SAMPLE_TCG_SET.code,
        name: SAMPLE_TCG_SET.name,
        icon: SAMPLE_TCG_SET.icon,
        printedTotal: SAMPLE_TCG_SET.printedTotal,
        owned: cards.filter(card => card.count > 0).length,
        total: cards.length,
        cards,
      },
    ],
  };
}

export function sampleRecycleTcgSelection(cardIds: readonly string[]): TcgRecycleView {
  const counts = owned.get(SAMPLE_TCG_ME.id)!;
  const reserved = reservedOf(SAMPLE_TCG_ME.id);
  let cards = 0;
  let fragments = 0;
  for (const cardId of cardIds) {
    const card = byId.get(cardId);
    if (!card) continue;
    const spare = Math.max(0, (counts.get(card.number) ?? 0) - 1 - (reserved.get(card.number) ?? 0));
    counts.set(card.number, (counts.get(card.number) ?? 0) - spare);
    cards += spare;
    fragments += spare * TCG_DEFAULT_DUPLICATE_FRAGMENTS[card.rarity];
  }
  const { boostersGained, summary } = sampleAddTcgFragments(fragments);
  return { ok: true, cards, fragmentsGained: fragments, boostersGained, summary };
}

export const samplePendingTcgTrades = (): TcgPendingTradesView => ({
  incoming: trades.filter(view => view.status === 'pending' && view.to.id === SAMPLE_TCG_ME.id && Date.parse(view.expiresAt) > Date.now()).length,
});

export function sampleTcgTrades(): TcgTradesView {
  return {
    enabled: true,
    incoming: trades.filter(view => isOpen(view) && view.to.id === SAMPLE_TCG_ME.id),
    outgoing: trades.filter(view => isOpen(view) && view.from.id === SAMPLE_TCG_ME.id),
    history: trades.filter(view => !isOpen(view)),
    rules: { tolerance: TOLERANCE, maxCards: TCG_TRADE_MAX_CARDS, weeklyLimit: 0, completedThisWeek, minServerDays: 14, minAccountDays: 30 },
  };
}

const numbersOf = (ids: readonly string[]) => ids.map(id => byId.get(id)?.number ?? 0);

const move = (memberId: string, numbers: readonly number[], delta: number) => {
  const counts = owned.get(memberId)!;
  for (const number of numbers) counts.set(number, (counts.get(number) ?? 0) + delta);
};

export function sampleProposeTcgTrade(input: { toUserId: string; offered: string[]; requested: string[] }, parentTradeId: string | null = null): TcgTradeResult {
  const partner = input.toUserId === SAMPLE_TCG_PARTNER.id ? SAMPLE_TCG_PARTNER : SAMPLE_TCG_ME;
  const created = trade(nextId++, SAMPLE_TCG_ME, partner, numbersOf(input.offered), numbersOf(input.requested), { createdAt: stamp(0), expiresAt: stamp(TCG_TRADE_TTL_MS), parentTradeId });
  trades = [created, ...trades];
  return { ok: true, trade: created, replayed: false };
}

export function sampleRespondTcgTrade(tradeId: string, action: 'accept' | 'refuse' | 'cancel'): TcgTradeResult {
  const target = trades.find(view => view.id === tradeId);
  if (!target || target.status !== 'pending') return { ok: false, reason: 'trade' };
  const status = action === 'accept' ? 'completed' : action === 'refuse' ? 'refused' : 'cancelled';
  if (action === 'accept') {
    const offered = target.offered.map(entry => entry.card.number);
    const requested = target.requested.map(entry => entry.card.number);
    move(target.from.id, offered, -1);
    move(target.from.id, requested, 1);
    move(target.to.id, requested, -1);
    move(target.to.id, offered, 1);
    completedThisWeek++;
  }
  const updated = { ...target, status, resolvedAt: stamp(0) } satisfies TcgTradeView;
  trades = trades.map(view => (view.id === tradeId ? updated : view));
  return { ok: true, trade: updated, replayed: false };
}

export function sampleCounterTcgTrade(tradeId: string, input: { offered: string[]; requested: string[] }): TcgTradeResult {
  const original = trades.find(view => view.id === tradeId);
  if (!original || original.status !== 'pending') return { ok: false, reason: 'trade' };
  trades = trades.map(view => (view.id === tradeId ? { ...view, status: 'countered', resolvedAt: stamp(0) } : view));
  return sampleProposeTcgTrade({ toUserId: original.from.id, ...input }, tradeId);
}

export const SAMPLE_TCG_TRADE_LOG: TcgTradeLogEntry[] = [
  {
    id: 'log-1',
    from: SAMPLE_TCG_PARTNER,
    to: SAMPLE_TCG_ME,
    offered: [{ title: 'Le Feu de camp', rarity: 'common', label: 'TRG 001' }],
    requested: [{ title: 'Le Feu de camp', rarity: 'common', label: 'TRG 001' }],
    status: 'completed',
    failure: null,
    createdAt: stamp(-2 * 86_400_000),
    resolvedAt: stamp(-86_400_000),
  },
  {
    id: 'log-2',
    from: { id: '9', displayName: 'Noah' },
    to: SAMPLE_TCG_PARTNER,
    offered: [{ title: 'Le Guetteur', rarity: 'rare', label: 'TRG 002' }],
    requested: [{ title: 'Le Guetteur', rarity: 'rare', label: 'TRG 002' }],
    status: 'blocked',
    failure: 'le compte Discord du proposant est trop récent',
    createdAt: stamp(-3_600_000),
    resolvedAt: stamp(-3_600_000),
  },
];
