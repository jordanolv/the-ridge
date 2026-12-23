import { randomBytes } from 'node:crypto';
import type { TcgPurchaseFailure } from '../tcg.types';

export type { TcgPurchaseFailure };

export const TCG_MAX_PURCHASE_QUANTITY = 10;
const LEASE_MS = 30_000;
const WAIT_STEP_MS = 150;
const WAIT_MAX_MS = 5_000;
const RECOVER_BATCH = 20;
export const STALE_PURCHASE_MS = 10_000;

export interface TcgPurchaseRecord {
  purchaseId: string;
  guildId: string;
  userId: string;
  requestId: string;
  boosterId: string;
  boosterName: string;
  quantity: number;
  unitPrice: number;
  total: number;
  weekKey: string;
  weeklyLimit: number | null;
  state: 'pending' | 'completed' | 'failed';
  failure: TcgPurchaseFailure | null;
  createdAt: Date;
}

export type NewTcgPurchase = Omit<TcgPurchaseRecord, 'state' | 'failure'>;

export interface TcgPurchaseStore {
  /** `null` : la demande est nouvelle et vient d'être réservée. Sinon, l'achat déjà enregistré pour cette clé. */
  reserve(purchase: NewTcgPurchase): Promise<TcgPurchaseRecord | null>;
  find(guildId: string, userId: string, requestId: string): Promise<TcgPurchaseRecord | null>;
  claim(purchaseId: string, now: Date, leaseUntil: Date): Promise<boolean>;
  renew(purchaseId: string, leaseUntil: Date, nextLeaseUntil: Date): Promise<boolean>;
  complete(purchaseId: string, leaseUntil: Date): Promise<void>;
  fail(purchaseId: string, leaseUntil: Date, failure: TcgPurchaseFailure): Promise<void>;
  stale(before: Date, now: Date, limit: number): Promise<TcgPurchaseRecord[]>;
}

export interface TcgPurchasableBooster {
  id: string;
  name: string;
  price: number;
}

export interface TcgPurchaseDeps {
  store: TcgPurchaseStore;
  isEnabled(guildId: string): Promise<boolean>;
  shopOpen(): Promise<boolean>;
  purchasableBooster(guildId: string, boosterId: string): Promise<TcgPurchasableBooster | null>;
  weeklyLimit(guildId: string): Promise<number | null>;
  reserveWeekly(purchase: TcgPurchaseRecord, receipt: string): Promise<boolean>;
  releaseWeekly(purchase: TcgPurchaseRecord, receipt: string): Promise<void>;
  debitOnce(userId: string, amount: number, receipt: string): Promise<'debited' | 'funds'>;
  grantOnce(purchase: TcgPurchaseRecord, receipt: string): Promise<void>;
  logBurnOnce(userId: string, amount: number, reason: string, receipt: string): Promise<void>;
  weekKey(now: Date): string;
  now(): number;
  sleep(ms: number): Promise<void>;
  newPurchaseId(): string;
}

export interface TcgPurchaseRequest {
  guildId: string;
  userId: string;
  boosterId: string;
  quantity: number;
  requestId: string;
}

export type TcgPurchaseResult = { ok: true; replayed: boolean; purchase: TcgPurchaseRecord } | { ok: false; reason: TcgPurchaseFailure };

export const newTcgPurchaseId = () => randomBytes(12).toString('hex');

export const tcgPurchaseReceipt = (purchase: Pick<TcgPurchaseRecord, 'purchaseId'>) => `tcg-shop:${purchase.purchaseId}`;

export const tcgPurchaseReason = (purchase: Pick<TcgPurchaseRecord, 'boosterName' | 'quantity'>) =>
  `TCG — ${purchase.quantity > 1 ? `${purchase.quantity} boosters` : 'booster'} ${purchase.boosterName}`;

const sameRequest = (record: TcgPurchaseRecord, request: TcgPurchaseRequest) => record.boosterId === request.boosterId && record.quantity === request.quantity;

const isQuantity = (value: number) => Number.isInteger(value) && value >= 1 && value <= TCG_MAX_PURCHASE_QUANTITY;

export class TcgPurchaseService {
  constructor(private readonly deps: TcgPurchaseDeps) {}

  async buy(request: TcgPurchaseRequest): Promise<TcgPurchaseResult> {
    if (!isQuantity(request.quantity)) return { ok: false, reason: 'quantity' };
    const previous = await this.deps.store.find(request.guildId, request.userId, request.requestId);
    if (previous) return sameRequest(previous, request) ? this.settle(previous, true) : { ok: false, reason: 'conflict' };

    if (!(await this.deps.isEnabled(request.guildId))) return { ok: false, reason: 'disabled' };
    if (!(await this.deps.shopOpen())) return { ok: false, reason: 'closed' };
    const booster = await this.deps.purchasableBooster(request.guildId, request.boosterId);
    if (!booster) return { ok: false, reason: 'booster' };

    const now = new Date(this.deps.now());
    const reservation: NewTcgPurchase = {
      purchaseId: this.deps.newPurchaseId(),
      guildId: request.guildId,
      userId: request.userId,
      requestId: request.requestId,
      boosterId: booster.id,
      boosterName: booster.name,
      quantity: request.quantity,
      unitPrice: booster.price,
      total: booster.price * request.quantity,
      weekKey: this.deps.weekKey(now),
      weeklyLimit: await this.deps.weeklyLimit(request.guildId),
      createdAt: now,
    };
    const existing = await this.deps.store.reserve(reservation);
    if (existing) return sameRequest(existing, request) ? this.settle(existing, true) : { ok: false, reason: 'conflict' };
    return this.settle({ ...reservation, state: 'pending', failure: null }, false);
  }

  async recoverStale(limit = RECOVER_BATCH): Promise<number> {
    const now = this.deps.now();
    const stale = await this.deps.store.stale(new Date(now - STALE_PURCHASE_MS), new Date(now), limit);
    let recovered = 0;
    for (const purchase of stale) {
      const result = await this.settle(purchase, true).catch(error => {
        console.error(`[TCG] reprise de l'achat ${purchase.purchaseId} :`, error);
        return null;
      });
      if (result && (result.ok || result.reason !== 'busy')) recovered++;
    }
    return recovered;
  }

  private async settle(purchase: TcgPurchaseRecord, replayed: boolean): Promise<TcgPurchaseResult> {
    let current = purchase;
    const waitUntil = this.deps.now() + WAIT_MAX_MS;
    while (current.state === 'pending') {
      const now = this.deps.now();
      const leaseUntil = new Date(now + LEASE_MS);
      if (await this.deps.store.claim(current.purchaseId, new Date(now), leaseUntil)) return this.run(current, leaseUntil, replayed);
      if (this.deps.now() >= waitUntil) return { ok: false, reason: 'busy' };
      await this.deps.sleep(WAIT_STEP_MS);
      current = (await this.deps.store.find(current.guildId, current.userId, current.requestId)) ?? current;
    }
    return this.outcome(current, replayed);
  }

  private outcome(purchase: TcgPurchaseRecord, replayed: boolean): TcgPurchaseResult {
    if (purchase.state === 'completed') return { ok: true, replayed, purchase };
    return { ok: false, reason: purchase.failure ?? 'busy' };
  }

  private async run(purchase: TcgPurchaseRecord, claimedUntil: Date, replayed: boolean): Promise<TcgPurchaseResult> {
    const receipt = tcgPurchaseReceipt(purchase);
    let leaseUntil = claimedUntil;
    const hold = async () => {
      const next = new Date(this.deps.now() + LEASE_MS);
      if (!(await this.deps.store.renew(purchase.purchaseId, leaseUntil, next))) throw new Error('bail de l’achat perdu');
      leaseUntil = next;
    };
    try {
      if (purchase.weeklyLimit !== null && !(await this.deps.reserveWeekly(purchase, receipt))) {
        return await this.failWith(purchase, leaseUntil, 'limit');
      }
      await hold();
      if ((await this.deps.debitOnce(purchase.userId, purchase.total, receipt)) === 'funds') {
        if (purchase.weeklyLimit !== null) await this.deps.releaseWeekly(purchase, receipt);
        return await this.failWith(purchase, leaseUntil, 'funds');
      }
      await hold();
      await this.deps.grantOnce(purchase, receipt);
      await hold();
      await this.deps.logBurnOnce(purchase.userId, purchase.total, tcgPurchaseReason(purchase), receipt);
      await this.deps.store.complete(purchase.purchaseId, leaseUntil);
    } catch (error) {
      console.error(`[TCG] achat ${purchase.purchaseId} interrompu, repris par le cron :`, error);
      return { ok: false, reason: 'busy' };
    }
    return { ok: true, replayed, purchase: { ...purchase, state: 'completed' } };
  }

  private async failWith(purchase: TcgPurchaseRecord, leaseUntil: Date, failure: TcgPurchaseFailure): Promise<TcgPurchaseResult> {
    await this.deps.store.fail(purchase.purchaseId, leaseUntil, failure);
    return { ok: false, reason: failure };
  }
}
