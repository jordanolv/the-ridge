import type { MountainRarity } from '../../../shared/peak-hunters';
import type { ExpeditionTierName } from '../activity.types';

export type PackRefusal = 'no-pack' | 'draw-failed' | 'interrupted';
export type PublishStatus = 'pending' | 'publishing' | 'published' | 'skipped' | 'failed';

export interface PackOpeningCard {
  mountainId: string;
  rarity: MountainRarity;
  isDuplicate: boolean;
  fragmentsGained: number;
  expeditionsAwarded: number;
}

export interface PackOpeningRecord {
  openingId: string;
  userId: string;
  guildId: string;
  requestId: string;
  tier: ExpeditionTierName;
  state: 'opening' | 'opened' | 'refused';
  refusal: PackRefusal | null;
  cards: PackOpeningCard[];
  createdAt: Date;
  publishStatus: PublishStatus | null;
  publishDeadlineAt: Date | null;
  revealedAt: Date | null;
  publishAttempts: number;
  publishLeaseUntil: Date | null;
  nextAttemptAt: Date | null;
  publishChannelId: string | null;
  publishedMessageId: string | null;
  publishError: string | null;
  recoveryChecks: number;
  nextRecoveryCheckAt: Date | null;
}

export type NewPackOpening = Pick<PackOpeningRecord, 'openingId' | 'userId' | 'guildId' | 'requestId' | 'tier' | 'createdAt'>;

export const reservedRecord = (opening: NewPackOpening): PackOpeningRecord => ({
  ...opening,
  state: 'opening',
  refusal: null,
  cards: [],
  publishStatus: null,
  publishDeadlineAt: null,
  revealedAt: null,
  publishAttempts: 0,
  publishLeaseUntil: null,
  nextAttemptAt: null,
  publishChannelId: null,
  publishedMessageId: null,
  publishError: null,
  recoveryChecks: 0,
  nextRecoveryCheckAt: null,
});

export type OpeningSettlement =
  | { state: 'opened'; cards: PackOpeningCard[]; publishDeadlineAt: Date }
  | { state: 'refused'; refusal: PackRefusal; nextRecoveryCheckAt?: Date | null };

export type PublicationOutcome =
  | { status: 'published'; channelId: string; messageId: string }
  | { status: 'pending'; channelId: string | null; nextAttemptAt: Date; error: string }
  | { status: 'skipped' | 'failed'; channelId: string | null; error: string };

export interface PackOpeningStore {
  /** `null` : la demande est nouvelle et vient d'être réservée. Sinon, l'ouverture déjà enregistrée pour cette clé. */
  reserve(opening: NewPackOpening): Promise<PackOpeningRecord | null>;
  find(openingId: string): Promise<PackOpeningRecord | null>;
  settle(openingId: string, settlement: OpeningSettlement): Promise<void>;
  /** Repousse l'échéance d'une publication en attente, jamais ne l'avance. */
  postponeDeadline(openingId: string, at: Date): Promise<void>;
  /** L'ouverture, pour le seul appel qui la marque comme révélée ; `null` pour tous les autres. */
  markRevealed(openingId: string, at: Date): Promise<PackOpeningRecord | null>;
  /** Prend la publication si elle attend, ou si le bail de la tentative précédente a expiré. */
  claimPublication(openingId: string, now: Date, leaseUntil: Date): Promise<PackOpeningRecord | null>;
  /** Fige le salon de publication avant le premier envoi Discord, tant que le bail est actif. */
  bindPublicationChannel(openingId: string, leaseUntil: Date, channelId: string): Promise<boolean>;
  /** N'écrit que si le bail est toujours celui de cette tentative. */
  completePublication(openingId: string, leaseUntil: Date, outcome: PublicationOutcome): Promise<boolean>;
  duePublications(now: Date, limit: number): Promise<string[]>;
  pendingOpenings(now: Date, limit: number): Promise<PackOpeningRecord[]>;
  scheduleRecoveryCheck(openingId: string, nextCheckAt: Date | null): Promise<void>;
}
