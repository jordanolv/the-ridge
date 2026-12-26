import type { TcgRarity } from '../tcg.types';
import type {
  TcgIllustrationCatalog,
  TcgIllustrationEstimate,
  TcgIllustrationFraming,
  TcgIllustrationGeneration,
  TcgIllustrationItemStatus,
  TcgIllustrationLotKind,
  TcgIllustrationPlan,
} from '../tcg-illustration.types';

export const TCG_ILLUSTRATION_FILE_KINDS = ['photo', 'style', 'candidate'] as const;
export type TcgIllustrationFileKind = (typeof TCG_ILLUSTRATION_FILE_KINDS)[number];

export interface TcgIllustrationFileRecord {
  id: string;
  kind: TcgIllustrationFileKind;
  ownerKey: string;
  contentType: string;
  byteSize: number;
  width: number;
  height: number;
  createdAt: Date;
}

export interface TcgIllustrationNewFile {
  kind: TcgIllustrationFileKind;
  ownerKey: string;
  data: Buffer;
  contentType: string;
  width: number;
  height: number;
}

export interface TcgIllustrationSubjectRecord {
  memberId: string;
  displayName: string;
  consent: { version: string; confirmedBy: string; confirmedAt: Date };
  photoIds: string[];
}

export interface TcgIllustrationStudioRecord {
  catalog: TcgIllustrationCatalog;
  generation: TcgIllustrationGeneration;
  styleReferenceIds: string[];
}

export interface TcgIllustrationLotRecord {
  id: string;
  guildId: string;
  requestId: string;
  kind: TcgIllustrationLotKind;
  plan: TcgIllustrationPlan;
  estimate: TcgIllustrationEstimate;
  createdBy: string;
  createdAt: Date;
  cancelledAt: Date | null;
}

export interface TcgIllustrationAssignment {
  cardId: string;
  assetId: string;
  done: boolean;
}

export type TcgIllustrationAssignedCard = Pick<TcgIllustrationAssignment, 'cardId' | 'assetId'>;

export interface TcgIllustrationItemRecord {
  id: string;
  guildId: string;
  lotId: string;
  key: string;
  memberId: string | null;
  memberName: string | null;
  sceneId: string;
  outfitId: string | null;
  settingId: string | null;
  rarity: TcgRarity;
  framing: TcgIllustrationFraming;
  variant: number;
  attempt: number;
  status: TcgIllustrationItemStatus;
  prompt: string;
  referenceIds: string[];
  submissionId: string | null;
  candidateFileId: string | null;
  error: string | null;
  costUsd: number;
  assignment: TcgIllustrationAssignment | null;
  /** Toutes les cartes qui ont reçu cette illustration, même remplacée depuis par « Autre carte ». */
  assignedCards: TcgIllustrationAssignedCard[];
  updatedAt: Date;
}

export type TcgIllustrationNewItem = Omit<TcgIllustrationItemRecord, 'id' | 'updatedAt'>;

export interface TcgIllustrationItemExpectation {
  statuses: readonly TcgIllustrationItemStatus[];
  attempt?: number;
  submissionId?: string | null;
}

export type TcgIllustrationItemPatch = Partial<
  Pick<TcgIllustrationItemRecord, 'attempt' | 'status' | 'prompt' | 'referenceIds' | 'submissionId' | 'candidateFileId' | 'error' | 'costUsd' | 'assignment'>
>;

export const TCG_ILLUSTRATION_SUBMISSION_STATES = ['creating', 'submitted', 'cancelling', 'collected', 'failed', 'cancelled'] as const;
export type TcgIllustrationSubmissionState = (typeof TCG_ILLUSTRATION_SUBMISSION_STATES)[number];

export interface TcgIllustrationSubmissionRecord {
  id: string;
  guildId: string;
  lotId: string;
  displayName: string;
  model: string;
  imageSize: string;
  items: { itemId: string; attempt: number }[];
  state: TcgIllustrationSubmissionState;
  providerName: string | null;
  leaseUntil: Date;
  nextPollAt: Date;
  attempts: number;
  cancelAttempts: number;
  error: string | null;
}

export type TcgIllustrationSubmissionPatch = Partial<
  Pick<TcgIllustrationSubmissionRecord, 'items' | 'state' | 'providerName' | 'leaseUntil' | 'nextPollAt' | 'attempts' | 'cancelAttempts' | 'error'>
>;

export interface TcgIllustrationStore {
  studio(guildId: string): Promise<TcgIllustrationStudioRecord | null>;
  saveStudio(guildId: string, fields: Pick<TcgIllustrationStudioRecord, 'catalog' | 'generation'>): Promise<void>;
  addStyleReference(guildId: string, fileId: string, max: number): Promise<boolean>;
  removeStyleReference(guildId: string, fileId: string): Promise<boolean>;

  subjects(guildId: string): Promise<TcgIllustrationSubjectRecord[]>;
  subject(guildId: string, memberId: string): Promise<TcgIllustrationSubjectRecord | null>;
  saveConsent(guildId: string, memberId: string, displayName: string, consent: TcgIllustrationSubjectRecord['consent']): Promise<TcgIllustrationSubjectRecord>;
  addPhoto(guildId: string, memberId: string, fileId: string, max: number): Promise<boolean>;
  removePhoto(guildId: string, memberId: string, fileId: string): Promise<boolean>;
  removeSubject(guildId: string, memberId: string): Promise<TcgIllustrationSubjectRecord | null>;

  /** Une candidate est rangée par `ownerKey` (élément × tentative) : la réenregistrer rend le même fichier. */
  saveFile(guildId: string, file: TcgIllustrationNewFile): Promise<TcgIllustrationFileRecord>;
  files(guildId: string, ids: readonly string[]): Promise<TcgIllustrationFileRecord[]>;
  readFile(guildId: string, id: string): Promise<{ file: TcgIllustrationFileRecord; data: Buffer } | null>;
  removeFiles(guildId: string, ids: readonly string[]): Promise<void>;

  insertLot(lot: Omit<TcgIllustrationLotRecord, 'id'>): Promise<{ lot: TcgIllustrationLotRecord; created: boolean }>;
  insertItems(items: readonly TcgIllustrationNewItem[]): Promise<void>;
  lots(guildId: string, limit: number): Promise<TcgIllustrationLotRecord[]>;
  lot(guildId: string, lotId: string): Promise<TcgIllustrationLotRecord | null>;
  markLotCancelled(guildId: string, lotId: string, at: Date): Promise<void>;
  items(guildId: string, lotIds: readonly string[]): Promise<TcgIllustrationItemRecord[]>;
  item(guildId: string, itemId: string): Promise<TcgIllustrationItemRecord | null>;
  memberItems(guildId: string, memberId: string): Promise<TcgIllustrationItemRecord[]>;
  updateItem(guildId: string, itemId: string, expected: TcgIllustrationItemExpectation, patch: TcgIllustrationItemPatch): Promise<TcgIllustrationItemRecord | null>;
  recordAssignedCard(guildId: string, itemId: string, card: TcgIllustrationAssignedCard): Promise<void>;
  queuedItems(limit: number): Promise<TcgIllustrationItemRecord[]>;
  claimItems(items: readonly { itemId: string; attempt: number }[], submissionId: string): Promise<TcgIllustrationItemRecord[]>;
  submissionItems(submissionId: string): Promise<TcgIllustrationItemRecord[]>;

  insertSubmission(submission: TcgIllustrationSubmissionRecord): Promise<void>;
  submissionsDue(now: Date, limit: number): Promise<TcgIllustrationSubmissionRecord[]>;
  lotSubmissions(guildId: string, lotId: string): Promise<TcgIllustrationSubmissionRecord[]>;
  /** Bail : une seule exécution traite un lot fournisseur à la fois, une exécution interrompue est reprise à son expiration. */
  takeSubmission(id: string, now: Date, leaseUntil: Date): Promise<TcgIllustrationSubmissionRecord | null>;
  /** Sans `states`, écrit sans condition ; avec, seulement si la soumission est encore dans l'un d'eux. */
  updateSubmission(id: string, patch: TcgIllustrationSubmissionPatch, states?: readonly TcgIllustrationSubmissionState[]): Promise<boolean>;
}
