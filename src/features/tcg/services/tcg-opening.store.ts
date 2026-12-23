import type { TcgRarity } from '../tcg.types';

export type TcgBoosterSource = 'stock' | 'transition';
export type TcgOpeningRefusal = 'no-booster' | 'expired';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Une ouverture encore en reprise au-delà est refusée : son reçu dans l'inventaire ne vit qu'un jour de plus. */
export const TCG_OPENING_EXPIRY_MS = 7 * DAY_MS;
export const TCG_OPENING_RECEIPT_RETENTION_MS = TCG_OPENING_EXPIRY_MS + DAY_MS;
export type TcgPublishStatus = 'pending' | 'publishing' | 'published' | 'skipped' | 'failed';

export interface TcgOpeningCard {
  cardId: string;
  rarity: TcgRarity;
  isNew: boolean;
}

export interface TcgOpeningRecord {
  openingId: string;
  guildId: string;
  userId: string;
  requestId: string;
  boosterId: string;
  source: TcgBoosterSource;
  state: 'opening' | 'opened' | 'refused';
  refusal: TcgOpeningRefusal | null;
  cards: TcgOpeningCard[];
  createdAt: Date;
  publishStatus: TcgPublishStatus | null;
  publishDeadlineAt: Date | null;
  revealedAt: Date | null;
  publishAttempts: number;
  publishLeaseUntil: Date | null;
  firstPublishAttemptAt: Date | null;
  nextAttemptAt: Date | null;
  publishChannelId: string | null;
  publishedMessageId: string | null;
  publishError: string | null;
}

export type NewTcgOpening = Pick<TcgOpeningRecord, 'openingId' | 'guildId' | 'userId' | 'requestId' | 'boosterId' | 'source' | 'cards' | 'createdAt'>;

export const reservedOpening = (opening: NewTcgOpening): TcgOpeningRecord => ({
  ...opening,
  state: 'opening',
  refusal: null,
  publishStatus: null,
  publishDeadlineAt: null,
  revealedAt: null,
  publishAttempts: 0,
  publishLeaseUntil: null,
  firstPublishAttemptAt: null,
  nextAttemptAt: null,
  publishChannelId: null,
  publishedMessageId: null,
  publishError: null,
});

export type TcgPublicationOutcome =
  | { status: 'published'; channelId: string; messageId: string }
  | { status: 'pending'; channelId: string | null; nextAttemptAt: Date; error: string; reachedDiscord: boolean }
  | { status: 'skipped' | 'failed'; channelId: string | null; error: string };

export interface TcgOpeningStore {
  /** `null` : la demande est nouvelle et vient d'être réservée. Sinon, l'ouverture déjà enregistrée pour cette clé. */
  reserve(opening: NewTcgOpening): Promise<TcgOpeningRecord | null>;
  find(openingId: string): Promise<TcgOpeningRecord | null>;
  findByRequest(guildId: string, userId: string, requestId: string): Promise<TcgOpeningRecord | null>;
  settleOpened(openingId: string, cards: TcgOpeningCard[], publishDeadlineAt: Date): Promise<void>;
  settleRefused(openingId: string, refusal: TcgOpeningRefusal): Promise<void>;
  staleOpenings(before: Date, limit: number): Promise<TcgOpeningRecord[]>;
  markRevealed(openingId: string, at: Date): Promise<void>;
  /** Prend une publication due, ou reprend une tentative dont le bail a expiré tant que Discord dédoublonne encore son `nonce`. */
  claimPublication(openingId: string, now: Date, leaseUntil: Date, nonceSince: Date): Promise<TcgOpeningRecord | null>;
  completePublication(openingId: string, leaseUntil: Date, outcome: TcgPublicationOutcome): Promise<boolean>;
  duePublications(now: Date, nonceSince: Date, limit: number): Promise<string[]>;
  /** Tentatives restées en vol au-delà de la fenêtre du `nonce` : passées en `failed`, jamais renvoyées à l'aveugle. */
  abandonUncertain(now: Date, nonceSince: Date, limit: number): Promise<TcgOpeningRecord[]>;
}

export type TcgCommitResult = { status: 'committed'; isNew: boolean[] } | { status: 'no-booster' };

export interface TcgOpeningCommit {
  guildId: string;
  userId: string;
  requestId: string;
  openingId: string;
  boosterId: string;
  source: TcgBoosterSource;
  cardIds: string[];
  openedAt: Date;
}

export interface TcgInventoryCommitter {
  /** Débit du booster, cartes et reçu en une écriture ; rejouée avec la même clé, rend le résultat déjà écrit. */
  commitOpening(commit: TcgOpeningCommit): Promise<TcgCommitResult>;
}
