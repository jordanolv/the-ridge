import { DEFAULT_EXPEDITION_RULES, type ExpeditionCancelReason, type ExpeditionRules, type ExpeditionRun } from '../expedition.types';
import type { DrawableMountain } from '../services/expedition-draw';
import { ExpeditionService, type ExpeditionCollection, type ExpeditionDebit, type ExpeditionRewards, type ExpeditionWallet } from '../services/expedition.service';
import { activeKey, newRunRecord, type ExpeditionRunStore } from '../services/expedition.store';

const tick = () => new Promise<void>(resolve => setImmediate(resolve));

const pendingDue = (run: ExpeditionRun, now: Date, nonceSince: Date) =>
  run.publishStatus === 'pending' && (!run.nextAttemptAt || run.nextAttemptAt <= now) && (!run.firstPublishAttemptAt || run.firstPublishAttemptAt >= nonceSince);

const leaseExpired = (run: ExpeditionRun, now: Date, nonceSince: Date) =>
  run.publishStatus === 'publishing' && run.publishLeaseUntil !== null && run.publishLeaseUntil < now && run.firstPublishAttemptAt !== null && run.firstPublishAttemptAt >= nonceSince;

/** Mêmes garanties que la base : une seule clé active par membre, écritures conditionnelles. */
export class MemoryExpeditionStore implements ExpeditionRunStore {
  readonly runs = new Map<string, ExpeditionRun & { activeKey: string | null }>();

  async active(guildId: string, userId: string) {
    await tick();
    const key = activeKey(guildId, userId);
    const run = [...this.runs.values()].find(candidate => candidate.activeKey === key);
    return run ? this.copy(run) : null;
  }

  async start(run: Parameters<ExpeditionRunStore['start']>[0]) {
    await tick();
    const key = activeKey(run.guildId, run.userId);
    if ([...this.runs.values()].some(candidate => candidate.activeKey === key)) return false;
    this.runs.set(run.runId, { ...newRunRecord(run), activeKey: key });
    return true;
  }

  async find(runId: string) {
    const run = this.runs.get(runId);
    return run ? this.copy(run) : null;
  }

  async due(now: Date, limit: number) {
    return [...this.runs.values()]
      .filter(run => run.status === 'active' && run.endsAt <= now)
      .sort((a, b) => a.endsAt.getTime() - b.endsAt.getTime())
      .slice(0, limit)
      .map(run => this.copy(run));
  }

  async confirmPayment(runId: string, at: Date) {
    await tick();
    const run = this.runs.get(runId);
    if (!run || run.status !== 'paying') return false;
    Object.assign(run, { status: 'active', paidAt: at });
    return true;
  }

  async cancelPayment(runId: string, reason: ExpeditionCancelReason, at: Date) {
    await tick();
    const run = this.runs.get(runId);
    if (!run || run.status !== 'paying') return false;
    Object.assign(run, { status: 'cancelled', activeKey: null, cancelReason: reason, cancelledAt: at });
    return true;
  }

  async unpaid(startedBefore: Date, limit: number) {
    return [...this.runs.values()]
      .filter(run => run.status === 'paying' && run.startedAt <= startedBefore)
      .slice(0, limit)
      .map(run => this.copy(run));
  }

  async unloggedPayments(paidBefore: Date, limit: number) {
    return [...this.runs.values()]
      .filter(run => run.paidAt !== null && run.paidAt <= paidBefore && !run.paymentLogged)
      .slice(0, limit)
      .map(run => this.copy(run));
  }

  async markPaymentLogged(runId: string) {
    const run = this.runs.get(runId);
    if (run) run.paymentLogged = true;
  }

  async fixArrival(runId: string, arrivedNew: boolean) {
    await tick();
    const run = this.runs.get(runId);
    if (run && run.arrivedNew === null) run.arrivedNew = arrivedNew;
    return this.find(runId);
  }

  async settle(runId: string, at: Date) {
    await tick();
    const run = this.runs.get(runId);
    if (!run || run.status !== 'active') return false;
    Object.assign(run, { status: 'settled', activeKey: null, settledAt: at, publishStatus: 'pending' });
    return true;
  }

  async claimPublication(runId: string, now: Date, leaseUntil: Date, nonceSince: Date) {
    const run = this.runs.get(runId);
    if (!run || run.status !== 'settled') return null;
    const expired = leaseExpired(run, now, nonceSince);
    if (!pendingDue(run, now, nonceSince) && !expired) return null;
    Object.assign(run, {
      publishStatus: 'publishing',
      publishLeaseUntil: leaseUntil,
      publishAttempts: run.publishAttempts + 1,
      firstPublishAttemptAt: run.firstPublishAttemptAt ?? now,
      publishReachedDiscord: run.publishReachedDiscord || expired,
    });
    return this.copy(run);
  }

  async completePublication(runId: string, leaseUntil: Date, outcome: Parameters<ExpeditionRunStore['completePublication']>[2]) {
    const run = this.runs.get(runId);
    if (!run || run.publishStatus !== 'publishing' || run.publishLeaseUntil?.getTime() !== leaseUntil.getTime()) return false;
    Object.assign(run, {
      publishStatus: outcome.status,
      publishChannelId: outcome.channelId,
      publishLeaseUntil: null,
      publishedMessageId: outcome.status === 'published' ? outcome.messageId : null,
      publishError: outcome.status === 'published' ? null : outcome.error,
      nextAttemptAt: outcome.status === 'pending' ? outcome.nextAttemptAt : null,
      ...(outcome.status === 'pending' && outcome.reachedDiscord ? { publishReachedDiscord: true } : {}),
      ...(outcome.status === 'pending' && !outcome.reachedDiscord ? { firstPublishAttemptAt: null } : {}),
    });
    return true;
  }

  async duePublications(now: Date, nonceSince: Date) {
    return [...this.runs.values()]
      .filter(run => run.status === 'settled' && (pendingDue(run, now, nonceSince) || leaseExpired(run, now, nonceSince)))
      .map(run => run.runId);
  }

  async abandonUncertain(now: Date, nonceSince: Date) {
    const abandoned: ExpeditionRun[] = [];
    for (const run of this.runs.values()) {
      const stale = run.firstPublishAttemptAt !== null && run.firstPublishAttemptAt < nonceSince;
      const inFlight = run.publishStatus === 'pending' || (run.publishStatus === 'publishing' && run.publishLeaseUntil !== null && run.publishLeaseUntil < now);
      if (stale && inFlight) {
        Object.assign(run, { publishStatus: 'failed', publishLeaseUntil: null, publishError: 'issue de l’envoi inconnue, pas de renvoi' });
        abandoned.push(this.copy(run));
      }
    }
    return abandoned;
  }

  private copy({ activeKey: _key, ...run }: ExpeditionRun & { activeKey: string | null }): ExpeditionRun {
    return structuredClone(run);
  }
}

/** Collection de montagnes en mémoire, avec la même règle que `unlockOnce` : une montagne n'est poussée qu'une fois. */
export class MemoryCollection implements ExpeditionCollection {
  readonly owned = new Map<string, { mountainId: string; at: Date }[]>();
  unlockCalls = 0;

  constructor(readonly catalog: readonly Omit<DrawableMountain, 'owned'>[]) {}

  seed(userId: string, ...mountainIds: string[]) {
    this.owned.set(userId, [...(this.owned.get(userId) ?? []), ...mountainIds.map(mountainId => ({ mountainId, at: new Date(0) }))]);
  }

  ids(userId: string) {
    return (this.owned.get(userId) ?? []).map(entry => entry.mountainId);
  }

  async mountains(userId: string) {
    const owned = new Set(this.ids(userId));
    return this.catalog.map(mountain => ({ ...mountain, owned: owned.has(mountain.id) }));
  }

  async owns(userId: string, mountainId: string) {
    return this.ids(userId).includes(mountainId);
  }

  async unlock(userId: string, mountainId: string, at: Date) {
    this.unlockCalls++;
    if (this.ids(userId).includes(mountainId)) return false;
    this.owned.set(userId, [...(this.owned.get(userId) ?? []), { mountainId, at }]);
    return true;
  }
}

/** Inventaire TCG en mémoire : fragments et boosters versés une seule fois par reçu. */
export class MemoryRewards implements ExpeditionRewards {
  readonly receipts = new Set<string>();
  readonly balances = new Map<string, { fragments: number; boosters: number }>();

  async credit(userId: string, reward: { fragments: number; boosters: number }, receipt: string) {
    if (this.receipts.has(`${userId}:${receipt}`)) return false;
    this.receipts.add(`${userId}:${receipt}`);
    const current = this.balances.get(userId) ?? { fragments: 0, boosters: 0 };
    this.balances.set(userId, { fragments: current.fragments + reward.fragments, boosters: current.boosters + reward.boosters });
    return true;
  }
}

/** Soldes en mémoire, mêmes règles que `debitExpeditionOnce` : un reçu de débit ou d'annulation par départ, posé en une écriture. */
export class MemoryWallet implements ExpeditionWallet {
  readonly money = new Map<string, number>();
  readonly receipts = new Map<string, 'debit' | 'void'>();
  readonly burns: { userId: string; amount: number; runId: string }[] = [];
  failNextDebitAfterWrite = false;

  async debit(userId: string, amount: number, runId: string): Promise<ExpeditionDebit> {
    await tick();
    const receipt = this.receipts.get(runId);
    if (receipt) return receipt === 'debit' ? 'debited' : 'voided';
    if ((this.money.get(userId) ?? 0) < amount) return 'funds';
    this.money.set(userId, (this.money.get(userId) ?? 0) - amount);
    this.receipts.set(runId, 'debit');
    if (this.failNextDebitAfterWrite) {
      this.failNextDebitAfterWrite = false;
      throw new Error('acquittement perdu');
    }
    return 'debited';
  }

  async closeUnpaid(_userId: string, runId: string) {
    await tick();
    if (!this.receipts.has(runId)) this.receipts.set(runId, 'void');
    return this.receipts.get(runId) === 'debit' ? ('paid' as const) : ('voided' as const);
  }

  async logDebit(run: ExpeditionRun) {
    if (!this.burns.some(burn => burn.runId === run.runId)) this.burns.push({ userId: run.userId, amount: run.price, runId: run.runId });
  }

  async balance(userId: string) {
    return this.money.get(userId) ?? 0;
  }
}

export const TEST_MOUNTAINS: readonly Omit<DrawableMountain, 'owned'>[] = [
  { id: 'Mont_Ventoux', rarity: 'common' },
  { id: 'Puy_de_Dome', rarity: 'common' },
  { id: 'Pic_du_Midi', rarity: 'rare' },
  { id: 'Mont_Blanc', rarity: 'epic' },
  { id: 'Everest', rarity: 'legendary' },
];

export interface ExpeditionWorld {
  service: ExpeditionService;
  store: MemoryExpeditionStore;
  collection: MemoryCollection;
  rewards: MemoryRewards;
  wallet: MemoryWallet;
  clock: { now: number };
  failures: unknown[];
  setRules(rules: ExpeditionRules): void;
}

export function expeditionWorld({ random = () => 0, now = Date.UTC(2026, 11, 29, 12), chargePrices = false } = {}): ExpeditionWorld {
  const store = new MemoryExpeditionStore();
  const collection = new MemoryCollection(TEST_MOUNTAINS);
  const rewards = new MemoryRewards();
  const wallet = new MemoryWallet();
  const clock = { now };
  const failures: unknown[] = [];
  let rules = DEFAULT_EXPEDITION_RULES;
  let ids = 0;
  const service = new ExpeditionService({
    store,
    wallet,
    chargePrices,
    rules: async () => rules,
    collection,
    rewards,
    random,
    now: () => clock.now,
    newRunId: () => `run-${++ids}`,
    reportFailure: async (_run, error) => {
      failures.push(error);
    },
  });
  return {
    service,
    store,
    collection,
    rewards,
    wallet,
    clock,
    failures,
    setRules: next => {
      rules = next;
    },
  };
}
