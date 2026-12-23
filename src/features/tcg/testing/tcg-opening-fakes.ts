import { addOpenedCards, exchangeCards, type TcgOwnedCardState } from '../services/tcg-inventory.math';
import {
  reservedOpening,
  type NewTcgOpening,
  type TcgCommitResult,
  type TcgInventoryCommitter,
  type TcgOpeningCommit,
  type TcgOpeningRecord,
  type TcgOpeningRefusal,
  type TcgOpeningStore,
} from '../services/tcg-opening.store';
import type { NewTcgPurchase, TcgPurchaseRecord, TcgPurchaseStore } from '../services/tcg-purchase.service';
import { fragmentGain, type TcgRecyclePlan } from '../services/tcg-rewards.rules';

const clone = <T>(value: T): T => structuredClone(value);

export class MemoryTcgOpeningStore implements TcgOpeningStore {
  readonly records = new Map<string, TcgOpeningRecord>();

  private byRequest(guildId: string, userId: string, requestId: string) {
    return [...this.records.values()].find(record => record.guildId === guildId && record.userId === userId && record.requestId === requestId);
  }

  async reserve(opening: NewTcgOpening) {
    const existing = this.byRequest(opening.guildId, opening.userId, opening.requestId);
    if (existing) return clone(existing);
    this.records.set(opening.openingId, reservedOpening(clone(opening)));
    return null;
  }

  async find(openingId: string) {
    const record = this.records.get(openingId);
    return record ? clone(record) : null;
  }

  async findByRequest(guildId: string, userId: string, requestId: string) {
    const record = this.byRequest(guildId, userId, requestId);
    return record ? clone(record) : null;
  }

  async settleOpened(openingId: string, cards: TcgOpeningRecord['cards'], publishDeadlineAt: Date) {
    const record = this.records.get(openingId);
    if (record?.state === 'opening') Object.assign(record, { state: 'opened', cards: clone(cards), publishStatus: 'pending', publishDeadlineAt });
  }

  async settleRefused(openingId: string, refusal: TcgOpeningRefusal) {
    const record = this.records.get(openingId);
    if (record?.state === 'opening') Object.assign(record, { state: 'refused', refusal });
  }

  async staleOpenings(before: Date, limit: number) {
    return [...this.records.values()].filter(record => record.state === 'opening' && record.createdAt < before).slice(0, limit).map(clone);
  }

  async markRevealed(openingId: string, at: Date) {
    const record = this.records.get(openingId);
    if (record?.state === 'opened' && !record.revealedAt) record.revealedAt = at;
  }

  private claimable(record: TcgOpeningRecord, now: Date, nonceSince: Date) {
    if (record.state !== 'opened') return false;
    if (record.publishStatus === 'pending') {
      const due = record.revealedAt !== null || (record.publishDeadlineAt !== null && record.publishDeadlineAt <= now);
      const ready = !record.nextAttemptAt || record.nextAttemptAt <= now;
      const window = !record.firstPublishAttemptAt || record.firstPublishAttemptAt >= nonceSince;
      return due && ready && window;
    }
    return record.publishStatus === 'publishing' && !!record.publishLeaseUntil && record.publishLeaseUntil < now && !!record.firstPublishAttemptAt && record.firstPublishAttemptAt >= nonceSince;
  }

  async claimPublication(openingId: string, now: Date, leaseUntil: Date, nonceSince: Date) {
    const record = this.records.get(openingId);
    if (!record || !this.claimable(record, now, nonceSince)) return null;
    Object.assign(record, { publishStatus: 'publishing', publishLeaseUntil: leaseUntil, publishAttempts: record.publishAttempts + 1 });
    record.firstPublishAttemptAt ??= now;
    return clone(record);
  }

  async completePublication(openingId: string, leaseUntil: Date, outcome: Parameters<TcgOpeningStore['completePublication']>[2]) {
    const record = this.records.get(openingId);
    if (!record || record.publishStatus !== 'publishing' || record.publishLeaseUntil?.getTime() !== leaseUntil.getTime()) return false;
    Object.assign(record, {
      publishStatus: outcome.status,
      publishChannelId: outcome.channelId,
      publishLeaseUntil: null,
      publishedMessageId: outcome.status === 'published' ? outcome.messageId : null,
      publishError: outcome.status === 'published' ? null : outcome.error,
      nextAttemptAt: outcome.status === 'pending' ? outcome.nextAttemptAt : null,
    });
    if (outcome.status === 'pending' && !outcome.reachedDiscord) record.firstPublishAttemptAt = null;
    return true;
  }

  async duePublications(now: Date, nonceSince: Date, limit: number) {
    return [...this.records.values()].filter(record => this.claimable(record, now, nonceSince)).slice(0, limit).map(record => record.openingId);
  }

  async abandonUncertain(now: Date, nonceSince: Date, limit: number) {
    const uncertain = [...this.records.values()].filter(
      record =>
        record.state === 'opened' &&
        !!record.firstPublishAttemptAt &&
        record.firstPublishAttemptAt < nonceSince &&
        (record.publishStatus === 'pending' || (record.publishStatus === 'publishing' && !!record.publishLeaseUntil && record.publishLeaseUntil < now)),
    );
    for (const record of uncertain.slice(0, limit)) Object.assign(record, { publishStatus: 'failed', publishLeaseUntil: null });
    return uncertain.slice(0, limit).map(clone);
  }
}

interface MemoryInventory {
  cards: TcgOwnedCardState[];
  boosters: Map<string, number>;
  transitionBoosters: number;
  fragments: number;
  receipts: Set<string>;
  openings: Map<string, boolean[]>;
}

export class MemoryTcgInventory implements TcgInventoryCommitter {
  readonly members = new Map<string, MemoryInventory>();
  commits = 0;
  failNextCommit = false;

  member(userId: string): MemoryInventory {
    let inventory = this.members.get(userId);
    if (!inventory) {
      inventory = { cards: [], boosters: new Map(), transitionBoosters: 0, fragments: 0, receipts: new Set(), openings: new Map() };
      this.members.set(userId, inventory);
    }
    return inventory;
  }

  give(userId: string, boosterId: string, count: number) {
    const inventory = this.member(userId);
    inventory.boosters.set(boosterId, (inventory.boosters.get(boosterId) ?? 0) + count);
  }

  async grantOnce(userId: string, boosterId: string, quantity: number, receipt: string) {
    const inventory = this.member(userId);
    if (inventory.receipts.has(receipt)) return;
    inventory.receipts.add(receipt);
    this.give(userId, boosterId, quantity);
  }

  async commitOpening(commit: TcgOpeningCommit): Promise<TcgCommitResult> {
    if (this.failNextCommit) {
      this.failNextCommit = false;
      throw new Error('panne Mongo simulée');
    }
    const inventory = this.member(commit.userId);
    const already = inventory.openings.get(commit.requestId);
    if (already) return { status: 'committed', isNew: [...already] };
    const stock = commit.source === 'transition' ? inventory.transitionBoosters : (inventory.boosters.get(commit.boosterId) ?? 0);
    if (stock < 1) return { status: 'no-booster' };
    if (commit.source === 'transition') inventory.transitionBoosters--;
    else inventory.boosters.set(commit.boosterId, stock - 1);
    const { cards, isNew } = addOpenedCards(inventory.cards, commit.cardIds, commit.openedAt);
    inventory.cards = cards;
    inventory.openings.set(commit.requestId, isNew);
    this.commits++;
    return { status: 'committed', isNew };
  }

  async owned(_guildId: string, userId: string) {
    return new Map(this.member(userId).cards.filter(card => card.count > 0).map(card => [card.cardId, card.count]));
  }

  async hasReceipt(_guildId: string, userId: string, receipt: string) {
    return this.member(userId).receipts.has(receipt);
  }

  async apply(_guildId: string, userId: string, receipt: string, remove: readonly string[], add: readonly string[], at: Date) {
    const inventory = this.member(userId);
    if (inventory.receipts.has(receipt)) return 'already' as const;
    const cards = exchangeCards(inventory.cards, remove, add, at);
    if (!cards) return 'missing' as const;
    inventory.cards = cards;
    inventory.receipts.add(receipt);
    return 'applied' as const;
  }

  async creditFreeBoosters(_guildId: string, userId: string, count: number, receipt?: string) {
    const inventory = this.member(userId);
    if (receipt && inventory.receipts.has(receipt)) return false;
    if (receipt) inventory.receipts.add(receipt);
    inventory.transitionBoosters += count;
    return true;
  }

  async addFragments(_guildId: string, userId: string, amount: number, perBooster: number) {
    const inventory = this.member(userId);
    const gain = fragmentGain(inventory.fragments, amount, perBooster);
    inventory.fragments = gain.fragments;
    inventory.transitionBoosters += gain.boosters;
    return gain;
  }

  async recycleDuplicates(guildId: string, userId: string, plan: (owned: readonly { cardId: string; count: number }[]) => TcgRecyclePlan, perBooster: number) {
    const inventory = this.member(userId);
    const recycle = plan(inventory.cards);
    if (recycle.cards === 0) return { cards: 0, fragmentsGained: 0, gain: { fragments: inventory.fragments, boosters: 0 } };
    inventory.cards = inventory.cards.map(card => ({ ...card, count: card.count - (recycle.spares.get(card.cardId) ?? 0) }));
    return { cards: recycle.cards, fragmentsGained: recycle.fragments, gain: await this.addFragments(guildId, userId, recycle.fragments, perBooster) };
  }
}

export class MemoryTcgPurchaseStore implements TcgPurchaseStore {
  readonly records = new Map<string, TcgPurchaseRecord & { leaseUntil: Date | null }>();

  private key(guildId: string, userId: string, requestId: string) {
    return `${guildId}:${userId}:${requestId}`;
  }

  async reserve(purchase: NewTcgPurchase) {
    const key = this.key(purchase.guildId, purchase.userId, purchase.requestId);
    const existing = this.records.get(key);
    if (existing) return clone(existing);
    this.records.set(key, { ...clone(purchase), state: 'pending', failure: null, leaseUntil: null });
    return null;
  }

  async find(guildId: string, userId: string, requestId: string) {
    const record = this.records.get(this.key(guildId, userId, requestId));
    return record ? clone(record) : null;
  }

  private byId(purchaseId: string) {
    return [...this.records.values()].find(record => record.purchaseId === purchaseId);
  }

  async claim(purchaseId: string, now: Date, leaseUntil: Date) {
    const record = this.byId(purchaseId);
    if (!record || record.state !== 'pending' || (record.leaseUntil && record.leaseUntil >= now)) return false;
    record.leaseUntil = leaseUntil;
    return true;
  }

  async renew(purchaseId: string, leaseUntil: Date, nextLeaseUntil: Date) {
    const record = this.byId(purchaseId);
    if (record?.state !== 'pending' || record.leaseUntil?.getTime() !== leaseUntil.getTime()) return false;
    record.leaseUntil = nextLeaseUntil;
    return true;
  }

  async complete(purchaseId: string, leaseUntil: Date) {
    const record = this.byId(purchaseId);
    if (record?.state === 'pending' && record.leaseUntil?.getTime() === leaseUntil.getTime()) Object.assign(record, { state: 'completed', leaseUntil: null });
  }

  async fail(purchaseId: string, leaseUntil: Date, failure: TcgPurchaseRecord['failure']) {
    const record = this.byId(purchaseId);
    if (record?.state === 'pending' && record.leaseUntil?.getTime() === leaseUntil.getTime()) Object.assign(record, { state: 'failed', failure, leaseUntil: null });
  }

  async stale(before: Date, now: Date, limit: number) {
    return [...this.records.values()]
      .filter(record => record.state === 'pending' && record.createdAt < before && (!record.leaseUntil || record.leaseUntil < now))
      .slice(0, limit)
      .map(clone);
  }
}

export class MemoryTcgWallet {
  readonly balances = new Map<string, number>();
  readonly debits = new Set<string>();
  readonly burns = new Map<string, number>();
  failNextDebit = false;

  async debitOnce(userId: string, amount: number, receipt: string): Promise<'debited' | 'funds'> {
    if (this.failNextDebit) {
      this.failNextDebit = false;
      throw new Error('panne Mongo simulée');
    }
    if (this.debits.has(receipt)) return 'debited';
    const balance = this.balances.get(userId) ?? 0;
    if (balance < amount) return 'funds';
    this.balances.set(userId, balance - amount);
    this.debits.add(receipt);
    return 'debited';
  }

  async logBurnOnce(_userId: string, amount: number, _reason: string, receipt: string) {
    if (!this.burns.has(receipt)) this.burns.set(receipt, amount);
  }
}

export class MemoryTcgShopWeeks {
  readonly bought = new Map<string, number>();
  readonly receipts = new Set<string>();

  async reserve(purchase: TcgPurchaseRecord, receipt: string) {
    if (this.receipts.has(receipt)) return true;
    const key = `${purchase.userId}:${purchase.weekKey}`;
    const current = this.bought.get(key) ?? 0;
    if (purchase.weeklyLimit !== null && current + purchase.quantity > purchase.weeklyLimit) return false;
    this.bought.set(key, current + purchase.quantity);
    this.receipts.add(receipt);
    return true;
  }

  async release(purchase: TcgPurchaseRecord, receipt: string) {
    if (!this.receipts.delete(receipt)) return;
    const key = `${purchase.userId}:${purchase.weekKey}`;
    this.bought.set(key, (this.bought.get(key) ?? 0) - purchase.quantity);
  }
}
