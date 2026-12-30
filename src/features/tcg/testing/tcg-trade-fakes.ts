import { TCG_OPEN_TRADE_STATUSES } from '../tcg.types';
import type { NewTcgTrade, TcgTradeQuota, TcgTradeRecord, TcgTradeStore } from '../services/tcg-trade.service';

const clone = (trade: TcgTradeRecord): TcgTradeRecord => structuredClone(trade);
const settling = (trade: TcgTradeRecord) => trade.status === 'accepting' || trade.status === 'failing';

export class MemoryTcgTradeStore implements TcgTradeStore {
  readonly trades = new Map<string, TcgTradeRecord>();

  private all() {
    return [...this.trades.values()];
  }

  async insert(trade: NewTcgTrade) {
    const existing = this.all().find(other => other.guildId === trade.guildId && other.fromUserId === trade.fromUserId && other.requestId === trade.requestId);
    if (existing) return { trade: clone(existing), created: false };
    const record: TcgTradeRecord = { ...structuredClone(trade), resolvedAt: trade.status === 'pending' ? null : trade.createdAt, leaseUntil: null, weekKey: null };
    this.trades.set(record.tradeId, record);
    return { trade: clone(record), created: true };
  }

  async find(guildId: string, tradeId: string) {
    const trade = this.trades.get(tradeId);
    return trade && trade.guildId === guildId ? clone(trade) : null;
  }

  async openOffers(guildId: string, userId: string) {
    return this.all()
      .filter(trade => trade.guildId === guildId && trade.fromUserId === userId && TCG_OPEN_TRADE_STATUSES.includes(trade.status))
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.tradeId.localeCompare(b.tradeId))
      .map(clone);
  }

  async blockedSince(guildId: string, fromUserId: string, toUserId: string, since: Date) {
    return this.all().some(
      trade => trade.guildId === guildId && trade.fromUserId === fromUserId && trade.toUserId === toUserId && trade.status === 'blocked' && trade.createdAt > since,
    );
  }

  async involving(guildId: string, userId: string, limit: number) {
    return this.all()
      .filter(trade => trade.guildId === guildId && trade.status !== 'blocked' && (trade.fromUserId === userId || trade.toUserId === userId))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit)
      .map(clone);
  }

  async transition(guildId: string, tradeId: string, from: readonly TcgTradeRecord['status'][], patch: Partial<TcgTradeRecord>, lease?: Date) {
    const trade = this.trades.get(tradeId);
    if (!trade || trade.guildId !== guildId || !from.includes(trade.status)) return null;
    if (lease && trade.leaseUntil?.getTime() !== lease.getTime()) return null;
    Object.assign(trade, structuredClone(patch));
    return clone(trade);
  }

  async renew(tradeId: string, leaseUntil: Date, nextLeaseUntil: Date) {
    const trade = this.trades.get(tradeId);
    if (!trade || !settling(trade) || trade.leaseUntil?.getTime() !== leaseUntil.getTime()) return false;
    trade.leaseUntil = nextLeaseUntil;
    return true;
  }

  async completedThisWeek(guildId: string, userId: string, weekKey: string) {
    return (await this.completedIdsThisWeek(guildId, userId, weekKey)).length;
  }

  async completedIdsThisWeek(guildId: string, userId: string, weekKey: string) {
    return this.all()
      .filter(trade => trade.guildId === guildId && trade.status === 'completed' && trade.weekKey === weekKey && (trade.fromUserId === userId || trade.toUserId === userId))
      .map(trade => trade.tradeId);
  }

  async expireDue(now: Date) {
    const due = this.all().filter(trade => trade.status === 'pending' && trade.expiresAt.getTime() <= now.getTime());
    for (const trade of due) Object.assign(trade, { status: 'expired', resolvedAt: now });
    return due.map(clone);
  }

  async stale(now: Date) {
    return this.all()
      .filter(trade => settling(trade) && (trade.leaseUntil?.getTime() ?? 0) < now.getTime())
      .map(clone);
  }

  async reclaim(tradeId: string, now: Date, leaseUntil: Date) {
    const trade = this.trades.get(tradeId);
    if (!trade || !settling(trade) || (trade.leaseUntil?.getTime() ?? 0) >= now.getTime()) return null;
    trade.leaseUntil = leaseUntil;
    return clone(trade);
  }
}

export class MemoryTcgTradeQuota implements TcgTradeQuota {
  readonly slots = new Map<string, string[]>();
  readonly reservedAt = new Map<string, Date>();
  writes = 0;

  private slotsOf(guildId: string, userId: string, weekKey: string) {
    const key = `${guildId}:${userId}:${weekKey}`;
    if (!this.slots.has(key)) this.slots.set(key, []);
    return this.slots.get(key)!;
  }

  async reserve(guildId: string, userId: string, weekKey: string, tradeId: string, limit: number, completed: readonly string[], at: Date) {
    this.writes += 1;
    const slots = this.slotsOf(guildId, userId, weekKey);
    for (const id of completed) if (!slots.includes(id)) slots.push(id);
    await Promise.resolve();
    if (!slots.includes(tradeId)) {
      if (slots.length >= limit) return false;
      slots.push(tradeId);
    }
    this.reservedAt.set(`${guildId}:${userId}:${weekKey}:${tradeId}`, at);
    return true;
  }

  async release(guildId: string, userId: string, weekKey: string, tradeId: string) {
    this.writes += 1;
    const slots = this.slotsOf(guildId, userId, weekKey);
    const index = slots.indexOf(tradeId);
    if (index >= 0) slots.splice(index, 1);
    this.reservedAt.delete(`${guildId}:${userId}:${weekKey}:${tradeId}`);
  }

  async holders(guildId: string, userId: string, weekKey: string) {
    return (this.slots.get(`${guildId}:${userId}:${weekKey}`) ?? []).map(tradeId => ({
      tradeId,
      reservedAt: this.reservedAt.get(`${guildId}:${userId}:${weekKey}:${tradeId}`) ?? null,
    }));
  }
}
