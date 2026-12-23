import { randomBytes } from 'node:crypto';
import type { PeakHuntersPackOpening, PeakHuntersPackReceipt } from '../../../shared/peak-hunters';
import type { ExpeditionTierName } from '../activity.types';
import { revealOffset } from '../pack-show.timeline';
import {
  reservedRecord,
  type NewPackOpening,
  type OpeningSettlement,
  type PackOpeningCard,
  type PackOpeningRecord,
  type PackOpeningStore,
  type PackRefusal,
} from './pack-opening.store';

const REQUEST_ID = /^[\w-]{8,64}$/;
const WAIT_STEP_MS = 200;
const WAIT_MAX_MS = 6_000;
const SETTLE_ATTEMPTS = 3;
const SETTLE_RETRY_MS = 200;
const RECOVER_BATCH = 20;
const INTERRUPTED_RECOVERY_CHECKS = 5;
const INTERRUPTED_RECOVERY_BASE_MS = 10_000;
/** Une réservation sans tirage au-delà : le processus est tombé pendant l'ouverture. */
const STALE_RESERVATION_MS = 60_000;
/** Marge laissée à l'écran du joueur pour signaler la fin de l'animation avant que le serveur publie seul. */
const REVEAL_GRACE_MS = 15_000;

export const isRequestId = (value: unknown): value is string => typeof value === 'string' && REQUEST_ID.test(value);

/** 24 caractères : sert aussi de `nonce` Discord, limité à 25. */
export const newOpeningId = () => randomBytes(12).toString('hex');

export const publishDeadline = (revealAt: number): Date => new Date(revealAt + REVEAL_GRACE_MS);

export interface PackOpeningRequest {
  userId: string;
  guildId: string;
  tier: ExpeditionTierName;
  requestId: string;
}

export type PackOpeningResult =
  | { status: 'opened'; opening: PackOpeningRecord; replayed: boolean }
  | { status: 'refused'; reason: PackRefusal }
  | { status: 'busy' };

export interface PackOpeningDeps {
  store: PackOpeningStore;
  draw(userId: string, tier: ExpeditionTierName, meta: { openingId: string; requestId: string }): Promise<PeakHuntersPackOpening>;
  findCommitted(userId: string, requestId: string): Promise<PeakHuntersPackReceipt | null>;
  now(): number;
  sleep(ms: number): Promise<void>;
  newOpeningId(): string;
}

type RecoveryOutcome =
  | { status: 'recovered'; opening: PackOpeningRecord; persisted: boolean }
  | { status: 'absent' }
  | { status: 'unavailable' };

const toOpeningCard = ({
  mountainId,
  rarity,
  isDuplicate,
  fragmentsGained,
  expeditionsAwarded,
}: Extract<PeakHuntersPackOpening, { ok: true }>['cards'][number]): PackOpeningCard => ({
  mountainId,
  rarity,
  isDuplicate,
  fragmentsGained,
  expeditionsAwarded,
});

export class PackOpeningService {
  constructor(private readonly deps: PackOpeningDeps) {}

  async open(request: PackOpeningRequest): Promise<PackOpeningResult> {
    const reservation = { ...request, openingId: this.deps.newOpeningId(), createdAt: new Date(this.deps.now()) };
    const existing = await this.deps.store.reserve(reservation);
    if (existing) return this.replay(existing);

    let drawn: PeakHuntersPackOpening;
    try {
      drawn = await this.deps.draw(request.userId, request.tier, {
        openingId: reservation.openingId,
        requestId: request.requestId,
      });
    } catch (error) {
      console.error('[Activity] tirage de pack interrompu :', error);
      return this.recoverAfterDrawError(reservation);
    }
    if ('reason' in drawn) return this.refuse(reservation.openingId, drawn.reason);

    const cards = drawn.cards.map(toOpeningCard);
    const publishDeadlineAt = publishDeadline(this.deps.now() + revealOffset(cards.length));
    await this.settleWithRetries(reservation.openingId, { state: 'opened', cards, publishDeadlineAt });

    const opening: PackOpeningRecord = {
      ...reservedRecord(reservation),
      state: 'opened',
      cards,
      publishStatus: 'pending',
      publishDeadlineAt,
    };
    return { status: 'opened', opening, replayed: false };
  }

  /** Une ouverture mise en file derrière une autre se révèle plus tard : le serveur n'avance jamais l'échéance. */
  postponeReveal(openingId: string, revealAt: number): Promise<void> {
    return this.deps.store.postponeDeadline(openingId, publishDeadline(revealAt));
  }

  async find(openingId: string): Promise<PackOpeningRecord | null> {
    const record = await this.deps.store.find(openingId);
    if (!record) return null;
    if (record.state === 'opening' || (record.state === 'refused' && record.refusal === 'interrupted')) {
      const recovery = await this.tryRecover(record);
      return recovery.status === 'recovered' && recovery.persisted ? recovery.opening : record;
    }
    return record;
  }

  /**
   * Réconcilie les réservations restées en `opening` (et les `interrupted` récentes susceptibles
   * d'un commit tardif) : si le reçu durable existe côté Peak Hunters, l'ouverture passe en
   * `opened` sans second tirage.
   */
  async recoverPending(limit = RECOVER_BATCH): Promise<number> {
    const now = this.deps.now();
    const pending = await this.deps.store.pendingOpenings(new Date(now), limit);
    let recovered = 0;
    for (const record of pending) {
      const outcome = await this.tryRecover(record);
      if (outcome.status === 'recovered') {
        if (outcome.persisted) recovered++;
        continue;
      }
      if (outcome.status !== 'absent') continue;
      if (record.state === 'opening') {
        if (now - record.createdAt.getTime() > STALE_RESERVATION_MS) {
          await this.deps.store
            .settle(record.openingId, {
              state: 'refused',
              refusal: 'interrupted',
              nextRecoveryCheckAt: new Date(now + INTERRUPTED_RECOVERY_BASE_MS),
            })
            .catch(() => undefined);
        }
      } else if (record.state === 'refused' && record.refusal === 'interrupted') {
        const nextCheck =
          record.recoveryChecks + 1 >= INTERRUPTED_RECOVERY_CHECKS
            ? null
            : new Date(now + INTERRUPTED_RECOVERY_BASE_MS * 2 ** record.recoveryChecks);
        await this.deps.store.scheduleRecoveryCheck(record.openingId, nextCheck).catch(() => undefined);
      }
    }
    return recovered;
  }

  private async refuse(openingId: string, reason: PackRefusal): Promise<PackOpeningResult> {
    const nextRecoveryCheckAt = reason === 'interrupted' ? new Date(this.deps.now() + INTERRUPTED_RECOVERY_BASE_MS) : null;
    await this.deps.store.settle(openingId, { state: 'refused', refusal: reason, nextRecoveryCheckAt }).catch(() => undefined);
    return { status: 'refused', reason };
  }

  private async settleWithRetries(openingId: string, settlement: OpeningSettlement): Promise<boolean> {
    for (let attempt = 0; attempt < SETTLE_ATTEMPTS; attempt++) {
      try {
        await this.deps.store.settle(openingId, settlement);
        return true;
      } catch (error) {
        if (attempt + 1 >= SETTLE_ATTEMPTS) {
          console.error('[Activity] ouverture de pack non enregistrée :', error);
          return false;
        }
        await this.deps.sleep(SETTLE_RETRY_MS * (attempt + 1));
      }
    }
    return false;
  }

  private async settleCommitted(
    record: PackOpeningRecord,
    receipt: PeakHuntersPackReceipt,
  ): Promise<{ opening: PackOpeningRecord; persisted: boolean }> {
    const cards = receipt.cards.map(card => ({ ...card }));
    const baseDeadline = publishDeadline(receipt.openedAt.getTime() + revealOffset(cards.length));
    const publishDeadlineAt =
      record.publishDeadlineAt && record.publishDeadlineAt > baseDeadline ? record.publishDeadlineAt : baseDeadline;
    const persisted = await this.settleWithRetries(record.openingId, { state: 'opened', cards, publishDeadlineAt });
    const latest = persisted ? await this.deps.store.find(record.openingId).catch(() => null) : null;
    const opening: PackOpeningRecord =
      latest && latest.state === 'opened'
        ? latest
        : { ...record, state: 'opened', cards, publishStatus: 'pending', publishDeadlineAt };
    return { opening, persisted };
  }

  private async tryRecover(record: PackOpeningRecord): Promise<RecoveryOutcome> {
    let receipt: PeakHuntersPackReceipt | null;
    try {
      receipt = await this.deps.findCommitted(record.userId, record.requestId);
    } catch (error) {
      console.error('[Activity] lecture du reçu de pack impossible :', error);
      return { status: 'unavailable' };
    }
    if (!receipt) return { status: 'absent' };
    const { opening, persisted } = await this.settleCommitted(record, receipt);
    return { status: 'recovered', opening, persisted };
  }

  private async recoverAfterDrawError(reservation: NewPackOpening): Promise<PackOpeningResult> {
    const recovery = await this.tryRecover(reservedRecord(reservation));
    if (recovery.status === 'recovered') return { status: 'opened', opening: recovery.opening, replayed: false };
    if (recovery.status === 'unavailable') return { status: 'busy' };
    return this.refuse(reservation.openingId, 'interrupted');
  }

  private async replay(existing: PackOpeningRecord): Promise<PackOpeningResult> {
    const waitUntil = this.deps.now() + WAIT_MAX_MS;
    let current = existing;
    while (current.state === 'opening') {
      const recovery = await this.tryRecover(current);
      if (recovery.status === 'recovered') return { status: 'opened', opening: recovery.opening, replayed: true };
      if (recovery.status === 'absent' && this.deps.now() - current.createdAt.getTime() > STALE_RESERVATION_MS) {
        return this.refuse(current.openingId, 'interrupted');
      }
      if (this.deps.now() >= waitUntil) return { status: 'busy' };
      await this.deps.sleep(WAIT_STEP_MS);
      current = (await this.deps.store.find(current.openingId)) ?? current;
    }
    if (current.state === 'refused') {
      if (current.refusal === 'interrupted') {
        const recovery = await this.tryRecover(current);
        if (recovery.status === 'recovered') return { status: 'opened', opening: recovery.opening, replayed: true };
        if (recovery.status === 'unavailable') return { status: 'busy' };
      }
      return { status: 'refused', reason: current.refusal ?? 'interrupted' };
    }
    return { status: 'opened', opening: current, replayed: true };
  }
}
