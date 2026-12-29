export const MEMBER_PHOTO_SLOTS = 3;
export const MEMBER_PHOTOS_MIN_FOR_REVIEW = 2;
export const MEMBER_PHOTO_MAX_BYTES = 10 * 1024 * 1024;
export const MEMBER_PHOTO_MIN_SIDE = 600;
export const MEMBER_PHOTO_MAX_SIDE = 12_000;
export const MEMBER_PHOTO_MAX_PIXELS = 50_000_000;
export const MEMBER_PHOTO_STORED_SIDE = 2048;
export const MEMBER_PHOTO_FORMATS = ['JPEG', 'PNG', 'WebP'] as const;

/** `incomplete` : moins de 2 photos, rien à valider. Un remplacement repasse en `pending`. */
export type MemberPhotosStatus = 'empty' | 'incomplete' | 'pending' | 'approved' | 'rejected';

export type MemberPhotosStorage = 'ready' | 'unavailable';

export interface MemberPhotoSlotView {
  slot: number;
  photo: { version: string; width: number; height: number; uploadedAt: string } | null;
}

export interface MemberPhotosLimits {
  minPhotos: number;
  maxPhotos: number;
  maxBytes: number;
  minSide: number;
  formats: readonly string[];
}

export interface MemberPhotosView {
  storage: MemberPhotosStorage;
  /** Vrai pour le seul compte autorisé à valider (`OWNER_DISCORD_ID`) : le front affiche alors l'onglet Validation. */
  reviewer: boolean;
  status: MemberPhotosStatus;
  slots: MemberPhotoSlotView[];
  limits: MemberPhotosLimits;
}

export interface MemberPhotosReviewSummary {
  userId: string;
  displayName: string;
  photoCount: number;
  status: MemberPhotosStatus;
  /** Renvoyées telles quelles avec la décision : `revision` repart à 1 quand une fiche est recréée, pas `generation`. */
  generation: string;
  revision: number;
  updatedAt: string;
  reviewedAt: string | null;
}

export interface MemberPhotosReviewList {
  storage: MemberPhotosStorage;
  members: MemberPhotosReviewSummary[];
}

export interface MemberPhotosReviewDetail extends MemberPhotosReviewSummary {
  slots: MemberPhotoSlotView[];
}

export type MemberPhotosReviewDecision = 'approve' | 'reject';

export type MemberPhotosReviewVersion = Pick<MemberPhotosReviewSummary, 'generation' | 'revision'>;

export type MemberPhotosResult<T> = { ok: true; data: T } | { ok: false; status: 400 | 403 | 404 | 409 | 413 | 415 | 422 | 429 | 503; error: string };
