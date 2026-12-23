import { randomBytes } from 'node:crypto';
import type { TcgBoosterSlot, TcgRarity } from '../tcg.types';
import { drawBooster, type TcgRandom } from './tcg-draw';
import {
  reservedOpening,
  TCG_OPENING_EXPIRY_MS,
  type TcgBoosterSource,
  type TcgInventoryCommitter,
  type TcgOpeningCard,
  type TcgOpeningRecord,
  type TcgOpeningRefusal,
  type TcgOpeningStore,
} from './tcg-opening.store';

const REQUEST_ID = /^[\w-]{8,64}$/;
const RECOVER_BATCH = 20;
/** Une réservation encore en `opening` au-delà : son processus est tombé, on termine l'écriture à sa place. */
export const STALE_OPENING_MS = 10_000;
const REVEAL_MS_PER_CARD = 2_500;
/** Marge laissée à l'écran du joueur pour signaler la fin de l'animation avant que le serveur publie seul. */
const REVEAL_GRACE_MS = 15_000;

export const isTcgRequestId = (value: unknown): value is string => typeof value === 'string' && REQUEST_ID.test(value);

/** 24 caractères : sert aussi de `nonce` Discord, limité à 25. */
export const newTcgOpeningId = () => randomBytes(12).toString('hex');

export const tcgPublishDeadline = (openedAt: number, cards: number): Date => new Date(openedAt + cards * REVEAL_MS_PER_CARD + REVEAL_GRACE_MS);

export interface TcgOpenableBooster {
  id: string;
  slots: TcgBoosterSlot[];
  pool: { id: string; rarity: TcgRarity }[];
}

export interface TcgOpeningRequest {
  guildId: string;
  userId: string;
  boosterId: string;
  source: TcgBoosterSource;
  requestId: string;
}

export type TcgOpeningResult =
  | { status: 'opened'; opening: TcgOpeningRecord; replayed: boolean }
  | { status: 'refused'; reason: TcgOpeningRefusal | 'booster' | 'disabled' | 'conflict' };

export interface TcgOpeningDeps {
  store: TcgOpeningStore;
  inventory: TcgInventoryCommitter;
  isEnabled(guildId: string): Promise<boolean>;
  openableBooster(guildId: string, boosterId: string): Promise<TcgOpenableBooster | null>;
  random: TcgRandom;
  now(): number;
  newOpeningId(): string;
}

const sameRequest = (record: TcgOpeningRecord, request: TcgOpeningRequest) =>
  record.boosterId === request.boosterId && record.source === request.source;

export class TcgOpeningService {
  constructor(private readonly deps: TcgOpeningDeps) {}

  async open(request: TcgOpeningRequest): Promise<TcgOpeningResult> {
    const previous = await this.deps.store.findByRequest(request.guildId, request.userId, request.requestId);
    if (previous) return this.replay(previous, request);
    if (!(await this.deps.isEnabled(request.guildId))) return { status: 'refused', reason: 'disabled' };
    const booster = await this.deps.openableBooster(request.guildId, request.boosterId);
    if (!booster) return { status: 'refused', reason: 'booster' };

    const cards: TcgOpeningCard[] = drawBooster(booster.pool, booster.slots, this.deps.random).map(card => ({
      cardId: card.id,
      rarity: card.rarity,
      isNew: false,
    }));
    const reservation = { ...request, openingId: this.deps.newOpeningId(), cards, createdAt: new Date(this.deps.now()) };
    const existing = await this.deps.store.reserve(reservation);
    if (existing) return this.replay(existing, request);
    return this.finish(reservedOpening(reservation), false);
  }

  async find(openingId: string): Promise<TcgOpeningRecord | null> {
    return this.deps.store.find(openingId);
  }

  /** Termine les ouvertures restées en `opening` : l'écriture est rejouable, rien n'est débité deux fois. */
  async recoverStale(limit = RECOVER_BATCH): Promise<number> {
    const stale = await this.deps.store.staleOpenings(new Date(this.deps.now() - STALE_OPENING_MS), limit);
    let recovered = 0;
    for (const record of stale) {
      try {
        await this.finish(record, true);
        recovered++;
      } catch (error) {
        console.error(`[TCG] reprise de l'ouverture ${record.openingId} :`, error);
      }
    }
    return recovered;
  }

  private async replay(existing: TcgOpeningRecord, request: TcgOpeningRequest): Promise<TcgOpeningResult> {
    if (!sameRequest(existing, request)) return { status: 'refused', reason: 'conflict' };
    if (existing.state === 'opening') return this.finish(existing, true);
    if (existing.state === 'refused') return { status: 'refused', reason: existing.refusal ?? 'no-booster' };
    return { status: 'opened', opening: existing, replayed: true };
  }

  private async finish(record: TcgOpeningRecord, replayed: boolean): Promise<TcgOpeningResult> {
    if (this.deps.now() - record.createdAt.getTime() > TCG_OPENING_EXPIRY_MS) {
      await this.deps.store.settleRefused(record.openingId, 'expired');
      return { status: 'refused', reason: 'expired' };
    }
    const committed = await this.deps.inventory.commitOpening({
      guildId: record.guildId,
      userId: record.userId,
      requestId: record.requestId,
      openingId: record.openingId,
      boosterId: record.boosterId,
      source: record.source,
      cardIds: record.cards.map(card => card.cardId),
      openedAt: record.createdAt,
    });
    if (committed.status === 'no-booster') {
      await this.deps.store.settleRefused(record.openingId, 'no-booster');
      return { status: 'refused', reason: 'no-booster' };
    }
    const cards = record.cards.map((card, index) => ({ ...card, isNew: committed.isNew[index] ?? false }));
    const publishDeadlineAt = tcgPublishDeadline(this.deps.now(), cards.length);
    await this.deps.store.settleOpened(record.openingId, cards, publishDeadlineAt);
    const latest = await this.deps.store.find(record.openingId);
    const opening: TcgOpeningRecord =
      latest?.state === 'opened' ? latest : { ...record, state: 'opened', cards, publishStatus: 'pending', publishDeadlineAt };
    return { status: 'opened', opening, replayed };
  }
}
