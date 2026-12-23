import type { Client } from 'discord.js';
import { parisWeekKey } from '../../../shared/time/week-key';
import { TcgTradeRepository } from '../repositories/tcg-trade.repository';
import {
  TCG_TRADE_MAX_CARDS,
  type TcgAlbumView,
  type TcgBuyResult,
  type TcgOpenResult,
  type TcgPlayerSummary,
  type TcgRecycleView,
  type TcgTradeMember,
  type TcgTradeResult,
  type TcgPendingTradesView,
  type TcgTradesView,
  type TcgTradeView,
  type TcgWeeklyResult,
} from '../tcg.types';
import { TcgCatalogRepository } from '../repositories/tcg-catalog.repository';
import type { TcgTradeOutcome, TcgTradeProposal, TcgTradeRecord } from './tcg-trade.service';
import type { TcgTradeRelease } from './tcg-trade.rules';
import { tcgTrades } from './tcg-trades.runtime';
import { tcgRewards } from './tcg-rewards.runtime';
import { TcgBoosterRepository } from '../repositories/tcg-booster.repository';
import { tcgAlbum, tcgOpenings, tcgPlayer, tcgPurchases } from './tcg-boosters.runtime';
import type { TcgBoosterSource } from './tcg-opening.store';

const summaryOrNull = (guildId: string, userId: string): Promise<TcgPlayerSummary | null> =>
  tcgPlayer()
    .summary(guildId, userId)
    .catch(error => {
      console.error('[TCG] résumé du joueur indisponible :', error);
      return null;
    });

export type TcgMemberNames = (userIds: readonly string[]) => Promise<Map<string, string>>;

const HISTORY_LIMIT = 30;

async function tradeViews(guildId: string, trades: readonly TcgTradeRecord[], names: TcgMemberNames): Promise<TcgTradeView[]> {
  const [displays, resolved] = await Promise.all([
    tcgPlayer().displays(guildId, trades.flatMap(trade => [...trade.offered, ...trade.requested])),
    names([...new Set(trades.flatMap(trade => [trade.fromUserId, trade.toUserId]))]),
  ]);
  const member = (id: string): TcgTradeMember => ({ id, displayName: resolved.get(id) ?? 'Membre parti' });
  const cards = (ids: readonly string[]) => ids.flatMap(id => (displays.has(id) ? [displays.get(id)!] : []));
  return trades.map(trade => ({
    id: trade.tradeId,
    from: member(trade.fromUserId),
    to: member(trade.toUserId),
    offered: cards(trade.offered),
    requested: cards(trade.requested),
    status: trade.status,
    failure: trade.failure,
    parentTradeId: trade.parentTradeId,
    createdAt: trade.createdAt.toISOString(),
    expiresAt: trade.expiresAt.toISOString(),
    resolvedAt: trade.resolvedAt?.toISOString() ?? null,
  }));
}

async function tradeResult(guildId: string, outcome: TcgTradeOutcome, names: TcgMemberNames): Promise<TcgTradeResult> {
  if ('reason' in outcome) return outcome.guard ? { ok: false, reason: outcome.reason, guard: outcome.guard } : { ok: false, reason: outcome.reason };
  const [trade] = await tradeViews(guildId, [outcome.trade], names);
  return { ok: true, trade, replayed: outcome.replayed };
}

export const TcgActivityService = {
  summary(guildId: string, userId: string): Promise<TcgPlayerSummary> {
    return tcgPlayer().summary(guildId, userId);
  },

  async buy(guildId: string, userId: string, input: { boosterId: string; quantity: number; requestId: string }): Promise<TcgBuyResult> {
    const result = await tcgPurchases().buy({ guildId, userId, ...input });
    const summary = await summaryOrNull(guildId, userId);
    if ('reason' in result) return { ok: false, reason: result.reason, summary };
    return { ok: true, replayed: result.replayed, quantity: result.purchase.quantity, total: result.purchase.total, summary };
  },

  async open(guildId: string, userId: string, input: { boosterId: string; source: TcgBoosterSource; requestId: string }): Promise<TcgOpenResult> {
    let result: Awaited<ReturnType<ReturnType<typeof tcgOpenings>['open']>>;
    try {
      result = await tcgOpenings().open({ guildId, userId, ...input });
    } catch (error) {
      console.error('[TCG] ouverture interrompue, reprise par le cron :', error);
      return { ok: false, reason: 'busy', summary: await summaryOrNull(guildId, userId) };
    }
    const summary = await summaryOrNull(guildId, userId);
    if (result.status === 'refused') return { ok: false, reason: result.reason, summary };
    const { opening, replayed } = result;
    const [cards, booster] = await Promise.all([tcgPlayer().revealed(guildId, opening.cards), TcgBoosterRepository.find(guildId, opening.boosterId)]);
    return {
      ok: true,
      opening: {
        openingId: opening.openingId,
        replayed,
        booster: { name: booster?.name ?? 'Booster', icon: booster?.icon ?? '', accentColor: booster?.accentColor ?? '#F5C451' },
        cards,
      },
      summary,
    };
  },

  async claimWeekly(guildId: string, userId: string): Promise<TcgWeeklyResult> {
    const result = await tcgRewards().claimWeekly(guildId, userId);
    const summary = await summaryOrNull(guildId, userId);
    return 'reason' in result ? { ok: false, reason: result.reason, summary } : { ok: true, boosters: result.boosters, summary };
  },

  async recycle(guildId: string, userId: string, cardIds: readonly string[] | null = null): Promise<TcgRecycleView> {
    const result = await tcgRewards().recycle(guildId, userId, cardIds);
    const summary = await summaryOrNull(guildId, userId);
    if ('reason' in result) return { ok: false, reason: result.reason, summary };
    return { ok: true, cards: result.cards, fragmentsGained: result.fragmentsGained, boostersGained: result.gain.boosters, summary };
  },

  async album(guildId: string, owner: TcgAlbumView['owner'], notice: TcgAlbumView['notice'], release: TcgTradeRelease | null = null): Promise<TcgAlbumView> {
    const config = await TcgCatalogRepository.config(guildId);
    return {
      enabled: config.enabled,
      owner,
      notice,
      trade: { tolerance: config.tradeRarityTolerance, maxCards: TCG_TRADE_MAX_CARDS },
      recycle: { fragments: config.duplicateFragments, perBooster: config.fragmentsPerBooster },
      sets: await tcgAlbum().sets(guildId, owner.id, release),
    };
  },

  async pendingTrades(guildId: string, userId: string): Promise<TcgPendingTradesView> {
    return { incoming: await TcgTradeRepository.pendingIncoming(guildId, userId, new Date()) };
  },

  async trades(guildId: string, userId: string, names: TcgMemberNames): Promise<TcgTradesView> {
    const [config, involved, completedThisWeek] = await Promise.all([
      TcgCatalogRepository.config(guildId),
      TcgTradeRepository.involving(guildId, userId, HISTORY_LIMIT),
      TcgTradeRepository.completedThisWeek(guildId, userId, parisWeekKey(new Date())),
    ]);
    const views = await tradeViews(guildId, involved, names);
    const open = (view: TcgTradeView) => view.status === 'pending' || view.status === 'accepting' || view.status === 'failing';
    return {
      enabled: config.enabled,
      incoming: views.filter(view => open(view) && view.to.id === userId),
      outgoing: views.filter(view => open(view) && view.from.id === userId),
      history: views.filter(view => !open(view)),
      rules: {
        tolerance: config.tradeRarityTolerance,
        maxCards: TCG_TRADE_MAX_CARDS,
        weeklyLimit: config.weeklyTradeLimit,
        completedThisWeek,
        minServerDays: config.tradeMinServerDays,
        minAccountDays: config.tradeMinAccountDays,
      },
    };
  },

  async propose(client: Client, proposal: TcgTradeProposal, names: TcgMemberNames): Promise<TcgTradeResult> {
    return tradeResult(proposal.guildId, await tcgTrades(client).propose(proposal), names);
  },

  async respond(
    client: Client,
    guildId: string,
    userId: string,
    tradeId: string,
    action: 'accept' | 'refuse' | 'cancel',
    names: TcgMemberNames,
  ): Promise<TcgTradeResult> {
    return tradeResult(guildId, await tcgTrades(client)[action](guildId, userId, tradeId), names);
  },

  async counter(
    client: Client,
    guildId: string,
    userId: string,
    tradeId: string,
    proposal: Pick<TcgTradeProposal, 'requestId' | 'offered' | 'requested'>,
    names: TcgMemberNames,
  ): Promise<TcgTradeResult> {
    return tradeResult(guildId, await tcgTrades(client).counter(guildId, userId, tradeId, proposal), names);
  },

  async ownOpening(openingId: string, userId: string): Promise<boolean> {
    const opening = await tcgOpenings().find(openingId);
    return opening?.userId === userId && opening.state === 'opened';
  },
};
