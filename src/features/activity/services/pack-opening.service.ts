import { randomBytes } from 'node:crypto';
import type { PackOpening } from '../../peak-hunters/services/pack.service';
import type { ExpeditionTierName } from '../activity.types';
import { revealOffset } from '../pack-show.timeline';
import { reservedRecord, type PackOpeningCard, type PackOpeningRecord, type PackOpeningStore, type PackRefusal } from './pack-opening.store';

const REQUEST_ID = /^[\w-]{8,64}$/;
const WAIT_STEP_MS = 200;
const WAIT_MAX_MS = 6_000;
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
  draw(userId: string, tier: ExpeditionTierName): Promise<PackOpening>;
  now(): number;
  sleep(ms: number): Promise<void>;
  newOpeningId(): string;
}

const toOpeningCard = ({ mountain, rarity, isDuplicate, fragmentsGained, expeditionsAwarded }: Extract<PackOpening, { ok: true }>['cards'][number]): PackOpeningCard => ({
  mountainId: mountain.id,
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

    let drawn: PackOpening;
    try {
      drawn = await this.deps.draw(request.userId, request.tier);
    } catch (error) {
      console.error('[Activity] tirage de pack interrompu :', error);
      return this.refuse(reservation.openingId, 'interrupted');
    }
    if ('reason' in drawn) return this.refuse(reservation.openingId, drawn.reason);

    const cards = drawn.cards.map(toOpeningCard);
    const publishDeadlineAt = publishDeadline(this.deps.now() + revealOffset(cards.length));
    await this.deps.store
      .settle(reservation.openingId, { state: 'opened', cards, publishDeadlineAt })
      .catch(error => console.error('[Activity] ouverture de pack non enregistrée :', error));

    const opening: PackOpeningRecord = { ...reservedRecord(reservation), state: 'opened', cards, publishStatus: 'pending', publishDeadlineAt };
    return { status: 'opened', opening, replayed: false };
  }

  /** Une ouverture mise en file derrière une autre se révèle plus tard : le serveur n'avance jamais l'échéance. */
  postponeReveal(openingId: string, revealAt: number): Promise<void> {
    return this.deps.store.postponeDeadline(openingId, publishDeadline(revealAt));
  }

  find(openingId: string): Promise<PackOpeningRecord | null> {
    return this.deps.store.find(openingId);
  }

  private async refuse(openingId: string, reason: PackRefusal): Promise<PackOpeningResult> {
    await this.deps.store.settle(openingId, { state: 'refused', refusal: reason }).catch(() => undefined);
    return { status: 'refused', reason };
  }

  private async replay(existing: PackOpeningRecord): Promise<PackOpeningResult> {
    const waitUntil = this.deps.now() + WAIT_MAX_MS;
    let current = existing;
    while (current.state === 'opening') {
      if (this.deps.now() - current.createdAt.getTime() > STALE_RESERVATION_MS) return { status: 'refused', reason: 'interrupted' };
      if (this.deps.now() >= waitUntil) return { status: 'busy' };
      await this.deps.sleep(WAIT_STEP_MS);
      current = (await this.deps.store.find(current.openingId)) ?? current;
    }
    if (current.state === 'refused') return { status: 'refused', reason: current.refusal ?? 'interrupted' };
    return { status: 'opened', opening: current, replayed: true };
  }
}
