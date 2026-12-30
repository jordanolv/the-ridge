import {
  TCG_TRADE_MAX_PENDING,
  TCG_TRADE_TTL_MS,
  type TcgConfigView,
  type TcgTradeFailure,
  type TcgTradeGuard,
  type TcgTradeStatus,
} from '../tcg.types';
import { checkTradeCards, copiesOf, hasCopies, overbooked, reservedCopies, reservedExcept, tradeGuard, type TcgMemberAges, type TcgTradeCard } from './tcg-trade.rules';

const LEASE_MS = 30_000;
const BLOCKED_LOG_MS = 3_600_000;

export interface TcgTradeRecord {
  tradeId: string;
  guildId: string;
  fromUserId: string;
  toUserId: string;
  requestId: string;
  offered: string[];
  requested: string[];
  status: TcgTradeStatus;
  failure: string | null;
  parentTradeId: string | null;
  createdAt: Date;
  expiresAt: Date;
  resolvedAt: Date | null;
  leaseUntil: Date | null;
  weekKey: string | null;
}

export type NewTcgTrade = Omit<TcgTradeRecord, 'resolvedAt' | 'leaseUntil' | 'weekKey'>;

export type TcgTradePatch = Partial<Pick<TcgTradeRecord, 'status' | 'failure' | 'resolvedAt' | 'leaseUntil' | 'weekKey'>>;

export interface TcgTradeStore {
  insert(trade: NewTcgTrade): Promise<{ trade: TcgTradeRecord; created: boolean }>;
  find(guildId: string, tradeId: string): Promise<TcgTradeRecord | null>;
  openOffers(guildId: string, userId: string): Promise<TcgTradeRecord[]>;
  involving(guildId: string, userId: string, limit: number): Promise<TcgTradeRecord[]>;
  blockedSince(guildId: string, fromUserId: string, toUserId: string, since: Date): Promise<boolean>;
  transition(guildId: string, tradeId: string, from: readonly TcgTradeStatus[], patch: TcgTradePatch, lease?: Date): Promise<TcgTradeRecord | null>;
  renew(tradeId: string, leaseUntil: Date, nextLeaseUntil: Date): Promise<boolean>;
  completedThisWeek(guildId: string, userId: string, weekKey: string): Promise<number>;
  completedIdsThisWeek(guildId: string, userId: string, weekKey: string): Promise<string[]>;
  expireDue(now: Date): Promise<TcgTradeRecord[]>;
  stale(now: Date): Promise<TcgTradeRecord[]>;
  reclaim(tradeId: string, now: Date, leaseUntil: Date): Promise<TcgTradeRecord | null>;
}

export type TcgTradeApply = 'applied' | 'already' | 'missing';

export interface TcgTradeInventory {
  owned(guildId: string, userId: string): Promise<Map<string, number>>;
  hasReceipt(guildId: string, userId: string, receipt: string): Promise<boolean>;
  apply(guildId: string, userId: string, receipt: string, remove: readonly string[], add: readonly string[], at: Date): Promise<TcgTradeApply>;
}

export interface TcgTradeQuotaHolder {
  tradeId: string;
  reservedAt: Date | null;
}

export interface TcgTradeQuota {
  reserve(guildId: string, userId: string, weekKey: string, tradeId: string, limit: number, completed: readonly string[], at: Date): Promise<boolean>;
  release(guildId: string, userId: string, weekKey: string, tradeId: string): Promise<void>;
  holders(guildId: string, userId: string, weekKey: string): Promise<TcgTradeQuotaHolder[]>;
}

const QUOTA_HOLDING_STATUSES: readonly TcgTradeStatus[] = ['pending', 'accepting', 'failing', 'completed'];
const QUOTA_UNCLAIMED_GRACE_MS = 5 * 60_000;

export type TcgTradeEvent = 'offer' | 'counter' | 'accepted' | 'refused' | 'failed';

export interface TcgTradeDeps {
  store: TcgTradeStore;
  quota: TcgTradeQuota;
  inventory: TcgTradeInventory;
  config(guildId: string): Promise<TcgConfigView>;
  cards(guildId: string, cardIds: readonly string[]): Promise<Map<string, TcgTradeCard>>;
  memberAges(userId: string): Promise<TcgMemberAges | null>;
  notify(event: TcgTradeEvent, trade: TcgTradeRecord): Promise<void>;
  blocked(trade: TcgTradeRecord, guard: TcgTradeGuard): Promise<void>;
  weekKey(now: Date): string;
  newId(): string;
  now(): number;
}

export interface TcgTradeProposal {
  guildId: string;
  fromUserId: string;
  toUserId: string;
  requestId: string;
  offered: string[];
  requested: string[];
}

export type TcgTradeOutcome = { ok: true; trade: TcgTradeRecord; replayed: boolean } | { ok: false; reason: TcgTradeFailure; guard?: TcgTradeGuard };

const refused = (reason: TcgTradeFailure, guard?: TcgTradeGuard): TcgTradeOutcome => (guard ? { ok: false, reason, guard } : { ok: false, reason });

export const tcgTradeReceipt = (tradeId: string, step: 'out' | 'swap' | 'in' | 'back') => `tcg-trade:${tradeId}:${step}`;

export class TcgTradeService {
  constructor(private readonly deps: TcgTradeDeps) {}

  async reserved(guildId: string, userId: string): Promise<Map<string, number>> {
    return reservedCopies(await this.deps.store.openOffers(guildId, userId));
  }

  async propose(proposal: TcgTradeProposal, parentTradeId: string | null = null): Promise<TcgTradeOutcome> {
    const { guildId, fromUserId, toUserId } = proposal;
    const config = await this.deps.config(guildId);
    if (!config.enabled) return refused('disabled');
    if (fromUserId === toUserId) return refused('self');
    const cards = await this.deps.cards(guildId, [...proposal.offered, ...proposal.requested]);
    const invalid = checkTradeCards(proposal.offered, proposal.requested, cards, config.tradeRarityTolerance);
    if (invalid) return refused(invalid);

    const now = this.deps.now();
    const draft: NewTcgTrade = {
      tradeId: this.deps.newId(),
      guildId,
      fromUserId,
      toUserId,
      requestId: proposal.requestId,
      offered: [...proposal.offered],
      requested: [...proposal.requested],
      status: 'pending',
      failure: null,
      parentTradeId,
      createdAt: new Date(now),
      expiresAt: new Date(now + TCG_TRADE_TTL_MS),
    };

    const guard = await this.guard(config, fromUserId, toUserId);
    if (guard) {
      if (await this.deps.store.blockedSince(guildId, fromUserId, toUserId, new Date(now - BLOCKED_LOG_MS))) return refused('guard', guard);
      const { trade, created } = await this.deps.store.insert({ ...draft, status: 'blocked', failure: guard });
      if (created) await this.deps.blocked(trade, guard);
      return refused('guard', guard);
    }

    const [mine, theirs, theirOffers, completed] = await Promise.all([
      this.deps.store.openOffers(guildId, fromUserId),
      this.deps.inventory.owned(guildId, toUserId),
      this.deps.store.openOffers(guildId, toUserId),
      this.deps.store.completedThisWeek(guildId, fromUserId, this.deps.weekKey(new Date(now))),
    ]);
    const replay = mine.find(trade => trade.requestId === proposal.requestId);
    if (replay) return { ok: true, trade: replay, replayed: true };
    if (mine.filter(trade => trade.status === 'pending').length >= TCG_TRADE_MAX_PENDING) return refused('too-many');
    if (config.weeklyTradeLimit > 0 && completed >= config.weeklyTradeLimit) return refused('limit');
    const owned = await this.deps.inventory.owned(guildId, fromUserId);
    if (!hasCopies(owned, reservedCopies(mine), copiesOf(draft.offered))) return refused('missing');
    const released = parentTradeId ? { tradeId: parentTradeId, toUserId: fromUserId } : null;
    if (!hasCopies(theirs, reservedExcept(theirOffers, released), copiesOf(draft.requested))) return refused('unavailable');

    const { trade, created } = await this.deps.store.insert(draft);
    if (!created) return trade.status === 'blocked' ? refused('guard', trade.failure as TcgTradeGuard) : { ok: true, trade, replayed: true };
    if (overbooked(owned, await this.deps.store.openOffers(guildId, fromUserId), trade.tradeId)) {
      await this.deps.store.transition(guildId, trade.tradeId, ['pending'], { status: 'cancelled', failure: 'missing', resolvedAt: new Date(this.deps.now()) });
      return refused('missing');
    }
    if (!parentTradeId) await this.deps.notify('offer', trade);
    return { ok: true, trade, replayed: false };
  }

  async counter(guildId: string, userId: string, tradeId: string, proposal: Pick<TcgTradeProposal, 'requestId' | 'offered' | 'requested'>): Promise<TcgTradeOutcome> {
    const original = await this.deps.store.find(guildId, tradeId);
    if (!original || original.toUserId !== userId) return refused('trade');
    if (original.status === 'countered') {
      const replay = (await this.deps.store.openOffers(guildId, userId)).find(trade => trade.requestId === proposal.requestId);
      return replay ? { ok: true, trade: replay, replayed: true } : refused('trade');
    }
    if (original.status !== 'pending') return refused('trade');
    if (original.expiresAt.getTime() <= this.deps.now()) return refused('expired');
    const outcome = await this.propose({ guildId, fromUserId: userId, toUserId: original.fromUserId, ...proposal }, original.tradeId);
    if (!outcome.ok) return outcome;
    const closed = await this.deps.store.transition(guildId, original.tradeId, ['pending'], { status: 'countered', resolvedAt: new Date(this.deps.now()) });
    if (!closed) {
      await this.deps.store.transition(guildId, outcome.trade.tradeId, ['pending'], { status: 'cancelled', failure: 'trade', resolvedAt: new Date(this.deps.now()) });
      return refused('trade');
    }
    await this.deps.notify('counter', outcome.trade);
    return outcome;
  }

  async refuse(guildId: string, userId: string, tradeId: string): Promise<TcgTradeOutcome> {
    const trade = await this.deps.store.find(guildId, tradeId);
    if (!trade || trade.toUserId !== userId) return refused('trade');
    if (trade.status === 'refused') return { ok: true, trade, replayed: true };
    const closed = await this.deps.store.transition(guildId, tradeId, ['pending'], { status: 'refused', resolvedAt: new Date(this.deps.now()) });
    if (!closed) return refused('trade');
    await this.deps.notify('refused', closed);
    return { ok: true, trade: closed, replayed: false };
  }

  async cancel(guildId: string, userId: string, tradeId: string): Promise<TcgTradeOutcome> {
    const trade = await this.deps.store.find(guildId, tradeId);
    if (!trade || trade.fromUserId !== userId) return refused('trade');
    if (trade.status === 'cancelled') return { ok: true, trade, replayed: true };
    const closed = await this.deps.store.transition(guildId, tradeId, ['pending'], { status: 'cancelled', resolvedAt: new Date(this.deps.now()) });
    return closed ? { ok: true, trade: closed, replayed: false } : refused('trade');
  }

  async accept(guildId: string, userId: string, tradeId: string): Promise<TcgTradeOutcome> {
    const trade = await this.deps.store.find(guildId, tradeId);
    if (!trade || trade.toUserId !== userId) return refused('trade');
    if (trade.status === 'completed') return { ok: true, trade, replayed: true };
    if (trade.status === 'accepting' || trade.status === 'failing') return refused('busy');
    if (trade.status !== 'pending') return refused('trade');
    const now = this.deps.now();
    if (trade.expiresAt.getTime() <= now) return refused('expired');

    const config = await this.deps.config(guildId);
    if (!config.enabled) return refused('disabled');
    const guard = await this.guard(config, trade.fromUserId, trade.toUserId);
    if (guard) {
      await this.deps.blocked(trade, guard);
      return refused('guard', guard);
    }
    const [owned, offers] = await Promise.all([this.deps.inventory.owned(guildId, userId), this.deps.store.openOffers(guildId, userId)]);
    if (!hasCopies(owned, reservedCopies(offers), copiesOf(trade.requested))) return refused('unavailable');

    const limit = config.weeklyTradeLimit;
    const weekKey = this.deps.weekKey(new Date(now));
    if (limit > 0 && !(await this.reserveQuota(trade, weekKey, limit))) return refused('limit');

    const leaseUntil = new Date(now + LEASE_MS);
    const claimed = await this.deps.store
      .transition(guildId, tradeId, ['pending'], { status: 'accepting', leaseUntil, ...(limit > 0 ? { weekKey } : {}) })
      .catch(async error => {
        if (limit > 0) await this.releaseUnlessHeld(trade, weekKey).catch(() => undefined);
        throw error;
      });
    if (!claimed) {
      if (limit > 0) await this.releaseUnlessHeld(trade, weekKey);
      return refused('trade');
    }
    try {
      const settled = await this.settle(claimed);
      return settled.status === 'completed' ? { ok: true, trade: settled, replayed: false } : refused(settled.status === 'failed' ? 'unavailable' : 'busy');
    } catch (error) {
      console.error(`[TCG] échange ${tradeId} interrompu, reprise par le cron :`, error);
      return refused('busy');
    }
  }

  async maintain(): Promise<void> {
    const now = new Date(this.deps.now());
    await this.deps.store.expireDue(now);
    for (const trade of await this.deps.store.stale(now)) {
      const claimed = await this.deps.store.reclaim(trade.tradeId, now, new Date(now.getTime() + LEASE_MS));
      if (!claimed) continue;
      await this.settle(claimed).catch(error => console.error(`[TCG] reprise de l'échange ${trade.tradeId} :`, error));
    }
  }

  private async reserveQuota(trade: TcgTradeRecord, weekKey: string, limit: number): Promise<boolean> {
    const { guildId, tradeId } = trade;
    const reserved: string[] = [];
    for (const member of [trade.fromUserId, trade.toUserId].sort()) {
      const completed = await this.deps.store.completedIdsThisWeek(guildId, member, weekKey);
      const reserve = () => this.deps.quota.reserve(guildId, member, weekKey, tradeId, limit, completed, new Date(this.deps.now()));
      if ((await reserve()) || ((await this.reclaimQuota(guildId, member, weekKey)) && (await reserve()))) {
        reserved.push(member);
        continue;
      }
      await Promise.all(reserved.map(holder => this.deps.quota.release(guildId, holder, weekKey, tradeId)));
      return false;
    }
    return true;
  }

  private async reclaimQuota(guildId: string, userId: string, weekKey: string): Promise<boolean> {
    let reclaimed = false;
    for (const holder of await this.deps.quota.holders(guildId, userId, weekKey)) {
      const trade = await this.deps.store.find(guildId, holder.tradeId);
      if (trade && QUOTA_HOLDING_STATUSES.includes(trade.status) && !(trade.status === 'pending' && this.unclaimed(holder))) continue;
      await this.deps.quota.release(guildId, userId, weekKey, holder.tradeId);
      reclaimed = true;
    }
    return reclaimed;
  }

  private unclaimed(holder: TcgTradeQuotaHolder): boolean {
    return holder.reservedAt !== null && this.deps.now() - holder.reservedAt.getTime() > QUOTA_UNCLAIMED_GRACE_MS;
  }

  private async releaseUnlessHeld(trade: TcgTradeRecord, weekKey: string): Promise<void> {
    const current = await this.deps.store.find(trade.guildId, trade.tradeId);
    if (current && current.status !== 'pending' && QUOTA_HOLDING_STATUSES.includes(current.status)) return;
    await this.releaseQuota({ ...trade, weekKey });
  }

  private async releaseQuota(trade: TcgTradeRecord): Promise<void> {
    const { guildId, tradeId, weekKey } = trade;
    if (!weekKey) return;
    await Promise.all([trade.fromUserId, trade.toUserId].map(member => this.deps.quota.release(guildId, member, weekKey, tradeId))).catch(error =>
      console.error(`[TCG] places hebdomadaires de l'échange ${tradeId} non rendues, reprises à la prochaine acceptation :`, error),
    );
  }

  private async guard(config: TcgConfigView, fromUserId: string, toUserId: string): Promise<TcgTradeGuard | null> {
    const [proposer, target] = await Promise.all([this.deps.memberAges(fromUserId), this.deps.memberAges(toUserId)]);
    return tradeGuard(proposer, target, config, this.deps.now());
  }

  private async settle(trade: TcgTradeRecord): Promise<TcgTradeRecord> {
    let leaseUntil = trade.leaseUntil!;
    const hold = async () => {
      const next = new Date(this.deps.now() + LEASE_MS);
      if (!(await this.deps.store.renew(trade.tradeId, leaseUntil, next))) throw new Error('bail de l’échange perdu');
      leaseUntil = next;
    };
    const { guildId, tradeId, fromUserId, toUserId, offered, requested } = trade;
    const at = new Date(this.deps.now());
    const move = async (from: TcgTradeStatus, patch: TcgTradePatch) => {
      const moved = await this.deps.store.transition(guildId, tradeId, [from], patch, leaseUntil);
      if (!moved) throw new Error('échange modifié pendant le règlement');
      return moved;
    };
    const finish = (from: TcgTradeStatus, patch: TcgTradePatch) => move(from, { ...patch, leaseUntil: null, resolvedAt: new Date(this.deps.now()) });
    const complete = async (from: TcgTradeStatus) => {
      await this.deps.inventory.apply(guildId, toUserId, tcgTradeReceipt(tradeId, 'in'), [], offered, at);
      await hold();
      const completed = await finish(from, { status: 'completed', failure: null, weekKey: trade.weekKey ?? this.deps.weekKey(at) });
      await this.deps.notify('accepted', completed);
      return completed;
    };

    if (trade.status === 'accepting') {
      const taken = await this.deps.inventory.apply(guildId, toUserId, tcgTradeReceipt(tradeId, 'out'), requested, [], at);
      if (taken === 'missing') {
        const failed = await finish('accepting', { status: 'failed', failure: 'unavailable' });
        await this.releaseQuota(failed);
        await this.deps.notify('failed', failed);
        return failed;
      }
      await hold();
      const swapped = await this.deps.inventory.apply(guildId, fromUserId, tcgTradeReceipt(tradeId, 'swap'), offered, requested, at);
      await hold();
      if (swapped === 'missing') return this.settle(await move('accepting', { status: 'failing', failure: 'missing' }));
      return complete('accepting');
    }

    if (trade.status === 'failing') {
      if (await this.deps.inventory.hasReceipt(guildId, fromUserId, tcgTradeReceipt(tradeId, 'swap'))) return complete('failing');
      await this.deps.inventory.apply(guildId, toUserId, tcgTradeReceipt(tradeId, 'back'), [], requested, at);
      await hold();
      const failed = await finish('failing', { status: 'failed' });
      await this.releaseQuota(failed);
      await this.deps.notify('failed', failed);
      return failed;
    }

    return trade;
  }
}
