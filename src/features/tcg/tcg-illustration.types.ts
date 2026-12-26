import type { TcgRarity } from './tcg.types';

export const TCG_ILLUSTRATION_FRAMINGS = ['classic', 'fullArt'] as const;
export type TcgIllustrationFraming = (typeof TCG_ILLUSTRATION_FRAMINGS)[number];

export const TCG_ILLUSTRATION_FRAMING_LABELS: Record<TcgIllustrationFraming, string> = {
  classic: 'Standard (fenêtre du cadre)',
  fullArt: 'Full art (toute la carte)',
};

/** Ratios acceptés par `imageConfig.aspectRatio` les plus proches de la fenêtre classique (≈ 1,19) et de la carte 5:7. */
export const TCG_ILLUSTRATION_ASPECT_RATIOS: Record<TcgIllustrationFraming, string> = {
  classic: '5:4',
  fullArt: '2:3',
};

export const TCG_ILLUSTRATION_SIZES = ['1K', '2K', '4K'] as const;
export type TcgIllustrationSize = (typeof TCG_ILLUSTRATION_SIZES)[number];

export const TCG_ILLUSTRATION_PHOTO_MAX_BYTES = 10 * 1024 * 1024;
export const TCG_ILLUSTRATION_PHOTO_MAX_SIDE = 1536;
/** Nano Banana 3 garde la ressemblance sur 4 images de personnage au plus. */
export const TCG_ILLUSTRATION_PHOTOS_PER_MEMBER = 4;
export const TCG_ILLUSTRATION_STYLE_REFERENCES = 3;
export const TCG_ILLUSTRATION_VARIANTS_MAX = 4;
export const TCG_ILLUSTRATION_CATALOG_ENTRIES_MAX = 40;

export const TCG_ILLUSTRATION_CONSENT_VERSION = 'v1';
export const TCG_ILLUSTRATION_CONSENT_TEXT =
  'Le membre a donné son accord explicite pour que ces photos servent à générer des illustrations de cartes du TCG The Ridge. ' +
  'Elles sont envoyées pour cela à Google (API Gemini, offre payante : pas d’entraînement sur ces données) et ne sont jamais publiées. ' +
  'Il sait qu’il peut demander leur suppression à tout moment.';

export const TCG_ILLUSTRATION_DEFAULT_MODEL = 'gemini-nano-banana-3';

export interface TcgIllustrationPricing {
  /** USD par million de jetons, tarif Batch. */
  inputPerMillion: number;
  textOutputPerMillion: number;
  imageOutputPerMillion: number;
  imageOutputTokens: Record<TcgIllustrationSize, number>;
  referenceImageTokens: number;
  promptTokens: number;
  thinkingTokens: number;
}

export interface TcgIllustrationGeneration {
  model: string;
  imageSize: TcgIllustrationSize;
  pricing: TcgIllustrationPricing;
  pilotSize: number;
  maxImagesPerLot: number;
}

export interface TcgIllustrationEntry {
  id: string;
  label: string;
  prompt: string;
  enabled: boolean;
}

export interface TcgIllustrationRarityDirection {
  rarity: TcgRarity;
  prompt: string;
}

export interface TcgIllustrationCatalog {
  theme: string;
  stylePrompt: string;
  scenes: TcgIllustrationEntry[];
  outfits: TcgIllustrationEntry[];
  settings: TcgIllustrationEntry[];
  rarities: TcgIllustrationRarityDirection[];
}

export type TcgIllustrationCatalogInput = Partial<TcgIllustrationCatalog> & { generation?: Partial<TcgIllustrationGeneration> };

export interface TcgIllustrationFileView {
  id: string;
  url: string;
  contentType: string;
  byteSize: number;
  width: number;
  height: number;
  createdAt: string;
}

export interface TcgIllustrationConsent {
  version: string;
  confirmedBy: string;
  confirmedAt: string;
}

export interface TcgIllustrationSubjectView {
  memberId: string;
  displayName: string;
  consent: TcgIllustrationConsent;
  photos: TcgIllustrationFileView[];
}

export interface TcgIllustrationSubjectInput {
  memberId: string;
  displayName: string;
  consent: boolean;
  consentVersion: string;
}

export const TCG_ILLUSTRATION_PROVIDERS = ['gemini', 'simulated', 'none'] as const;
export type TcgIllustrationProviderName = (typeof TCG_ILLUSTRATION_PROVIDERS)[number];

export interface TcgIllustrationProviderStatus {
  name: TcgIllustrationProviderName;
  ready: boolean;
  /** Un fournisseur simulé ne coûte rien : l'estimation reste affichée mais n'est jamais facturée. */
  billable: boolean;
}

export const TCG_ILLUSTRATION_LOT_KINDS = ['pilot', 'full'] as const;
export type TcgIllustrationLotKind = (typeof TCG_ILLUSTRATION_LOT_KINDS)[number];

export interface TcgIllustrationPlan {
  kind: TcgIllustrationLotKind;
  memberIds: string[];
  sceneIds: string[];
  outfitIds: string[];
  settingIds: string[];
  rarities: TcgRarity[];
  framings: TcgIllustrationFraming[];
  variants: number;
}

export interface TcgIllustrationEstimate {
  model: string;
  imageSize: TcgIllustrationSize;
  imageCount: number;
  combinations: number;
  perImageUsd: number;
  totalUsd: number;
  inputTokens: number;
  outputImageTokens: number;
  thinkingTokens: number;
  pricing: TcgIllustrationPricing;
  billable: boolean;
}

export const TCG_ILLUSTRATION_ITEM_STATUSES = ['queued', 'submitted', 'ready', 'failed', 'approved', 'rejected', 'assigned', 'cancelled'] as const;
export type TcgIllustrationItemStatus = (typeof TCG_ILLUSTRATION_ITEM_STATUSES)[number];

export const TCG_ILLUSTRATION_ITEM_STATUS_LABELS: Record<TcgIllustrationItemStatus, string> = {
  queued: 'En file',
  submitted: 'En génération',
  ready: 'À valider',
  failed: 'Échec',
  approved: 'Validée',
  rejected: 'Refusée',
  assigned: 'Associée',
  cancelled: 'Annulée',
};

export interface TcgIllustrationItemView {
  id: string;
  lotId: string;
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
  candidate: TcgIllustrationFileView | null;
  error: string | null;
  costUsd: number;
  assignedCardId: string | null;
  updatedAt: string;
}

export type TcgIllustrationLotStatus = 'running' | 'review' | 'done' | 'cancelled';

export interface TcgIllustrationLotSummary {
  id: string;
  kind: TcgIllustrationLotKind;
  status: TcgIllustrationLotStatus;
  createdBy: string;
  createdAt: string;
  estimate: TcgIllustrationEstimate;
  spentUsd: number;
  counts: Record<TcgIllustrationItemStatus, number>;
}

export interface TcgIllustrationLotView {
  lot: TcgIllustrationLotSummary;
  items: TcgIllustrationItemView[];
  /** `pending` : l'annulation chez Google est réessayée par le cron ; `unconfirmed` : abandonnée, à vérifier à la main. */
  remoteCancel: 'pending' | 'unconfirmed' | null;
}

export interface TcgIllustrationCardToReview {
  cardId: string;
  label: string;
}

export interface TcgIllustrationSubjectRemoval {
  photosDeleted: number;
  candidatesDeleted: number;
  cardsToReview: TcgIllustrationCardToReview[];
}

export interface TcgIllustrationStudioView {
  catalog: TcgIllustrationCatalog;
  generation: TcgIllustrationGeneration;
  styleReferences: TcgIllustrationFileView[];
  subjects: TcgIllustrationSubjectView[];
  provider: TcgIllustrationProviderStatus;
  lots: TcgIllustrationLotSummary[];
  consent: { version: string; text: string };
}

export interface TcgIllustrationLotInput {
  requestId: string;
  plan: TcgIllustrationPlan;
  confirm: boolean;
  expectedTotalUsd: number;
}

export interface TcgIllustrationRegenerateInput {
  attempt: number;
  confirm: boolean;
  expectedUsd: number;
}

export interface TcgIllustrationAssignInput {
  cardId: string;
  confirmLive?: boolean;
}

export interface TcgIllustrationAssignResult {
  item: TcgIllustrationItemView;
  cardId: string;
  assetId: string;
  imageUrl: string;
}

export const tcgIllustrationFileUrl = (fileId: string) => `/api/activity/admin/tcg/illustrations/files/${fileId}`;

export const roundUsd = (value: number) => Math.round(value * 10_000) / 10_000;
