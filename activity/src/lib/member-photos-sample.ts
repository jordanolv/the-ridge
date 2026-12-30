import {
  MEMBER_PHOTO_FORMATS,
  MEMBER_PHOTO_MAX_BYTES,
  MEMBER_PHOTO_MIN_SIDE,
  MEMBER_PHOTO_SLOTS,
  MEMBER_PHOTOS_MIN_FOR_REVIEW,
  type MemberPhotoSlotView,
  type MemberPhotosReviewDetail,
  type MemberPhotosReviewSummary,
  type MemberPhotosStatus,
  type MemberPhotosView,
} from '../../../src/features/member-photos/member-photos.types';
import type { MemberPhotosApi } from './member-photos-api';
import { PhotosApiError } from './member-photos-error';

const ACCEPTED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

/** Portraits fictifs dessinés en SVG : l'aperçu n'embarque aucune vraie photo. */
function portrait(background: string, skin: string, hair: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 500"><rect width="400" height="500" fill="${background}"/><ellipse cx="200" cy="520" rx="170" ry="150" fill="${hair}" opacity=".85"/><ellipse cx="200" cy="215" rx="92" ry="112" fill="${skin}"/><path d="M108 200c0-80 50-118 92-118s92 38 92 118c-20-46-52-62-92-62s-72 16-92 62z" fill="${hair}"/><circle cx="166" cy="222" r="8" fill="#16212f"/><circle cx="234" cy="222" r="8" fill="#16212f"/><path d="M172 282c18 14 38 14 56 0" stroke="#16212f" stroke-width="7" fill="none" stroke-linecap="round"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

interface SamplePhoto {
  url: string;
  width: number;
  height: number;
  uploadedAt: number;
}

interface SampleMember {
  userId: string;
  displayName: string;
  photos: (SamplePhoto | null)[];
  revision: number;
  decision: 'approved' | 'rejected' | null;
}

const DAY = 86_400_000;
const photoOf = (url: string, daysAgo: number): SamplePhoto => ({ url, width: 1536, height: 2048, uploadedAt: Date.now() - daysAgo * DAY });

/** `?photos=none` : aperçu d'un membre sans photo ; `?photos=error` : la lecture échoue. */
const previewPhotos = () => new URLSearchParams(window.location.search).get('photos');

const own: SampleMember = {
  userId: '100000000000000001',
  displayName: 'Toi',
  photos: previewPhotos() === 'none' ? [null, null, null] : [photoOf(portrait('#cfe8f8', '#f1c7a5', '#5b3a29'), 2), photoOf(portrait('#e8ddc9', '#f1c7a5', '#5b3a29'), 2), null],
  revision: 2,
  decision: null,
};

const others: SampleMember[] = [
  {
    userId: '100000000000000002',
    displayName: 'Camille (fictif)',
    photos: [photoOf(portrait('#d9e7d2', '#8d5a3b', '#1d1410'), 1), photoOf(portrait('#f3d9c4', '#8d5a3b', '#1d1410'), 1), photoOf(portrait('#dcd3f0', '#8d5a3b', '#1d1410'), 1)],
    revision: 3,
    decision: null,
  },
  {
    userId: '100000000000000003',
    displayName: 'Noé (fictif)',
    photos: [photoOf(portrait('#f5e6b8', '#e9b48f', '#c98b2f'), 5), photoOf(portrait('#cde3f0', '#e9b48f', '#c98b2f'), 5), null],
    revision: 2,
    decision: 'approved',
  },
  {
    userId: '100000000000000004',
    displayName: 'Inès (fictif)',
    photos: [photoOf(portrait('#f0d4dc', '#c68863', '#2b1b14'), 3), photoOf(portrait('#e1ecd9', '#c68863', '#2b1b14'), 3), null],
    revision: 2,
    decision: 'rejected',
  },
];

const count = (member: SampleMember) => member.photos.filter(Boolean).length;

function statusOf(member: SampleMember): MemberPhotosStatus {
  if (count(member) === 0) return 'empty';
  if (count(member) < MEMBER_PHOTOS_MIN_FOR_REVIEW) return 'incomplete';
  return member.decision ?? 'pending';
}

const slotsOf = (member: SampleMember): MemberPhotoSlotView[] =>
  Array.from({ length: MEMBER_PHOTO_SLOTS }, (_, slot) => {
    const photo = member.photos[slot];
    return { slot, photo: photo ? { version: photo.url.slice(-8), width: photo.width, height: photo.height, uploadedAt: new Date(photo.uploadedAt).toISOString() } : null };
  });

const isReviewer = () => new URLSearchParams(window.location.search).get('as') === 'reviewer';

const ownView = (): MemberPhotosView => ({
  storage: 'ready',
  reviewer: isReviewer(),
  status: statusOf(own),
  slots: slotsOf(own),
  limits: { minPhotos: MEMBER_PHOTOS_MIN_FOR_REVIEW, maxPhotos: MEMBER_PHOTO_SLOTS, maxBytes: MEMBER_PHOTO_MAX_BYTES, minSide: MEMBER_PHOTO_MIN_SIDE, formats: MEMBER_PHOTO_FORMATS },
});

const summaryOf = (member: SampleMember): MemberPhotosReviewSummary => ({
  userId: member.userId,
  displayName: member.displayName,
  photoCount: count(member),
  status: statusOf(member),
  generation: `apercu-${member.userId}`,
  revision: member.revision,
  updatedAt: new Date(Math.max(...member.photos.map(photo => photo?.uploadedAt ?? 0))).toISOString(),
  reviewedAt: member.decision ? new Date().toISOString() : null,
});

const reviewed = () => (own.photos.some(Boolean) ? [...others, own] : others);

function memberOf(userId: string): SampleMember {
  const member = reviewed().find(candidate => candidate.userId === userId);
  if (!member) throw new PhotosApiError('Aucune photo pour ce membre', 404);
  return member;
}

const delay = <T>(value: () => T) => new Promise<T>((resolve, reject) => setTimeout(() => {
  try {
    resolve(value());
  } catch (error) {
    reject(error);
  }
}, 250));

async function dimensionsOf(file: Blob): Promise<{ width: number; height: number }> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new PhotosApiError('Photo illisible : essaie une autre image', 415);
  const size = { width: bitmap.width, height: bitmap.height };
  bitmap.close();
  return size;
}

export function previewPhotosApi(): MemberPhotosApi {
  return {
    view: () =>
      delay(() => {
        if (previewPhotos() === 'error') throw new PhotosApiError('Aperçu : lecture des photos en échec', 503);
        return ownView();
      }),

    async upload(slot, file) {
      if (!ACCEPTED_TYPES.has(file.type)) throw new PhotosApiError('Format refusé : JPEG, PNG ou WebP uniquement', 415);
      if (file.size > MEMBER_PHOTO_MAX_BYTES) throw new PhotosApiError('Photo trop lourde : 10 Mo au maximum', 413);
      const { width, height } = await dimensionsOf(file);
      if (Math.min(width, height) < MEMBER_PHOTO_MIN_SIDE) {
        throw new PhotosApiError(`Photo trop petite (${width} × ${height} px) : au moins ${MEMBER_PHOTO_MIN_SIDE} px de large et de haut`, 422);
      }
      own.photos[slot] = { url: URL.createObjectURL(file), width, height, uploadedAt: Date.now() };
      own.revision += 1;
      own.decision = null;
      return delay(ownView);
    },

    removeAll() {
      own.photos = [null, null, null];
      own.revision += 1;
      own.decision = null;
      return delay(ownView);
    },

    ownPhotoUrl: slot => own.photos[slot]?.url ?? '',

    reviewList: () => delay(() => ({ storage: 'ready' as const, members: reviewed().map(summaryOf) })),

    reviewDetail: userId => delay((): MemberPhotosReviewDetail => ({ ...summaryOf(memberOf(userId)), slots: slotsOf(memberOf(userId)) })),

    reviewPhotoUrl: (userId, slot) => memberOf(userId).photos[slot]?.url ?? '',

    decide: (userId, decision, seen) =>
      delay(() => {
        const member = memberOf(userId);
        if (summaryOf(member).generation !== seen.generation || member.revision !== seen.revision) throw new PhotosApiError('Les photos ont changé depuis l’affichage : recharge avant de décider.', 409);
        member.decision = decision === 'approve' ? 'approved' : 'rejected';
        return { ...summaryOf(member), slots: slotsOf(member) };
      }),
  };
}
