import {
  MEMBER_PHOTO_FORMATS,
  MEMBER_PHOTO_MAX_BYTES,
  MEMBER_PHOTO_MIN_SIDE,
  MEMBER_PHOTO_SLOTS,
  MEMBER_PHOTOS_MIN_FOR_REVIEW,
  type MemberPhotoSlotView,
  type MemberPhotosResult,
  type MemberPhotosReviewDetail,
  type MemberPhotosReviewList,
  type MemberPhotosReviewSummary,
  type MemberPhotosStatus,
  type MemberPhotosView,
} from '../member-photos.types';
import type { MemberPhotoRecord, MemberPhotosRecord, MemberPhotosRepository } from '../repositories/member-photos.repository';
import type { PhotoSanitizer } from './photo-image';
import type { PhotoStorage, StoredPhotoRef } from './photo-storage';

export interface MemberPhotosLog {
  info(message: string, title: string): Promise<void>;
}

export interface MemberPhotosDeps {
  repository: MemberPhotosRepository;
  storage: PhotoStorage;
  sanitize: PhotoSanitizer;
  guildId(): string | undefined;
  /** Le seul compte qui valide : `OWNER_DISCORD_ID`. Absent, personne ne valide ni ne consulte les photos des autres. */
  reviewerId(): string | undefined;
  displayName(userId: string): Promise<string | null>;
  log: MemberPhotosLog;
  now(): Date;
}

const SAVE_ATTEMPTS = 3;

const LIMITS = {
  minPhotos: MEMBER_PHOTOS_MIN_FOR_REVIEW,
  maxPhotos: MEMBER_PHOTO_SLOTS,
  maxBytes: MEMBER_PHOTO_MAX_BYTES,
  minSide: MEMBER_PHOTO_MIN_SIDE,
  formats: MEMBER_PHOTO_FORMATS,
};

const fail = <T>(status: 400 | 403 | 404 | 409 | 413 | 415 | 422 | 429 | 503, error: string): MemberPhotosResult<T> => ({ ok: false, status, error });
const done = <T>(data: T): MemberPhotosResult<T> => ({ ok: true, data });

const STORAGE_CLOSED = 'Le dépôt de photos n’est pas encore ouvert : réessaie plus tard.';
const NO_GUILD = 'Serveur Discord inconnu';
const NOT_REVIEWER = 'Réservé à la personne chargée de la validation';
const BUSY = 'Un envoi ou une suppression est déjà en cours : attends qu’il se termine.';
const CHANGED = 'Les photos ont changé depuis l’affichage : recharge avant de décider.';

export function parseSlot(raw: unknown): number | null {
  const slot = typeof raw === 'string' && /^\d$/.test(raw) ? Number(raw) : raw;
  return typeof slot === 'number' && Number.isInteger(slot) && slot >= 0 && slot < MEMBER_PHOTO_SLOTS ? slot : null;
}

function statusOf(record: MemberPhotosRecord | null): MemberPhotosStatus {
  const count = record?.photos.length ?? 0;
  if (!record || count === 0) return 'empty';
  const decided = record.review?.revision === record.revision ? record.review.status : null;
  if (decided === 'rejected') return 'rejected';
  if (count < MEMBER_PHOTOS_MIN_FOR_REVIEW) return 'incomplete';
  return decided === 'approved' ? 'approved' : 'pending';
}

function slotsOf(record: MemberPhotosRecord | null): MemberPhotoSlotView[] {
  return Array.from({ length: MEMBER_PHOTO_SLOTS }, (_, slot) => {
    const photo = record?.photos.find(candidate => candidate.slot === slot);
    return {
      slot,
      photo: photo ? { version: photoVersion(photo), width: photo.width, height: photo.height, uploadedAt: new Date(photo.uploadedAt).toISOString() } : null,
    };
  });
}

const photoVersion = (photo: Pick<MemberPhotoRecord, 'fileId'>) => photo.fileId.slice(0, 8);

const refOf = (record: Pick<MemberPhotosRecord, 'userId'>, photo: Pick<MemberPhotoRecord, 'fileId'>): StoredPhotoRef => ({
  userId: record.userId,
  fileId: photo.fileId,
});

const mention = (userId: string) => `<@${userId}>`;

export function memberPhotosService(deps: MemberPhotosDeps) {
  const busy = new Set<string>();

  async function exclusively<T>(userId: string, run: () => Promise<MemberPhotosResult<T>>): Promise<MemberPhotosResult<T>> {
    if (busy.has(userId)) return fail(429, BUSY);
    busy.add(userId);
    try {
      return await run();
    } finally {
      busy.delete(userId);
    }
  }

  function isReviewer(userId: string): boolean {
    const reviewerId = deps.reviewerId();
    return Boolean(reviewerId) && reviewerId === userId;
  }

  async function view(userId: string): Promise<MemberPhotosView> {
    const guildId = deps.guildId();
    const record = guildId ? await deps.repository.find(guildId, userId) : null;
    return {
      storage: guildId ? await deps.storage.status() : 'unavailable',
      reviewer: isReviewer(userId),
      status: statusOf(record),
      slots: slotsOf(record),
      limits: LIMITS,
    };
  }

  async function storePhoto(guildId: string, userId: string, photo: MemberPhotoRecord): Promise<MemberPhotoRecord | null | 'conflict'> {
    for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt += 1) {
      const current = await deps.repository.find(guildId, userId);
      const previous = current?.photos.find(candidate => candidate.slot === photo.slot) ?? null;
      const photos = [...(current?.photos ?? []).filter(candidate => candidate.slot !== photo.slot), photo].sort((a, b) => a.slot - b.slot);
      if (await deps.repository.savePhotos(guildId, userId, current?.revision ?? null, photos, deps.now())) return previous;
    }
    return 'conflict';
  }

  async function upload(userId: string, rawSlot: unknown, body: Buffer | null): Promise<MemberPhotosResult<MemberPhotosView>> {
    const guildId = deps.guildId();
    if (!guildId) return fail(503, NO_GUILD);
    const slot = parseSlot(rawSlot);
    if (slot === null) return fail(400, 'Emplacement inconnu');
    return exclusively(userId, async () => {
      if ((await deps.storage.status()) !== 'ready') return fail(503, STORAGE_CLOSED);
      const sanitized = await deps.sanitize(body);
      if (sanitized.ok === false) return sanitized;
      const pseudo = await deps.displayName(userId).catch(() => null);
      const fileId = await deps.storage.write(userId, pseudo, sanitized.data.data).catch(() => null);
      if (!fileId) return fail(503, STORAGE_CLOSED);

      const photo: MemberPhotoRecord = { slot, fileId, width: sanitized.data.width, height: sanitized.data.height, bytes: sanitized.data.data.length, uploadedAt: deps.now() };
      const previous = await storePhoto(guildId, userId, photo).catch(() => 'conflict' as const);
      if (previous === 'conflict') {
        await deps.storage.remove([{ userId, fileId }]);
        return fail(409, 'Tes photos ont changé pendant l’envoi : réessaie.');
      }
      if (previous) await deps.storage.remove([{ userId, fileId: previous.fileId }]);
      return done(await view(userId));
    });
  }

  async function ownFile(userId: string, rawSlot: unknown): Promise<Buffer | null> {
    const guildId = deps.guildId();
    const slot = parseSlot(rawSlot);
    if (!guildId || slot === null) return null;
    const record = await deps.repository.find(guildId, userId);
    const photo = record?.photos.find(candidate => candidate.slot === slot);
    return record && photo ? deps.storage.read(refOf(record, photo)) : null;
  }

  /**
   * Fiche et validation effacées d'abord : plus rien n'y renvoie, même si l'effacement des fichiers échoue (le ménage le reprend).
   * Refusée pendant un envoi : celui-ci recréerait la fiche avec sa photo juste après l'effacement.
   */
  async function removeAll(userId: string): Promise<MemberPhotosResult<MemberPhotosView>> {
    const guildId = deps.guildId();
    if (!guildId) return fail(503, NO_GUILD);
    return exclusively(userId, async () => {
      const previous = await deps.repository.removeAll(guildId, userId);
      if (previous) {
        await deps.storage.remove(previous.photos.map(photo => refOf(previous, photo)));
        await deps.log.info(`${mention(userId)} a supprimé ses photos (${previous.photos.length}).`, 'Mes photos · suppression');
      }
      return done(await view(userId));
    });
  }

  async function summaryOf(record: MemberPhotosRecord): Promise<MemberPhotosReviewSummary> {
    const reviewed = record.review?.revision === record.revision ? record.review?.reviewedAt : undefined;
    return {
      userId: record.userId,
      displayName: (await deps.displayName(record.userId).catch(() => null)) ?? record.userId,
      photoCount: record.photos.length,
      status: statusOf(record),
      generation: record.generation,
      revision: record.revision,
      updatedAt: new Date(record.updatedAt).toISOString(),
      reviewedAt: reviewed ? new Date(reviewed).toISOString() : null,
    };
  }

  async function reviewerContext(reviewerId: string): Promise<MemberPhotosResult<string>> {
    if (!isReviewer(reviewerId)) return fail(403, NOT_REVIEWER);
    const guildId = deps.guildId();
    return guildId ? done(guildId) : fail(503, NO_GUILD);
  }

  async function detail(guildId: string, userId: string): Promise<MemberPhotosResult<MemberPhotosReviewDetail>> {
    const record = await deps.repository.find(guildId, userId);
    if (!record) return fail(404, 'Aucune photo pour ce membre');
    return done({ ...(await summaryOf(record)), slots: slotsOf(record) });
  }

  return {
    view,
    upload,
    ownFile,
    removeAll,
    isReviewer,

    async reviewList(reviewerId: string): Promise<MemberPhotosResult<MemberPhotosReviewList>> {
      const context = await reviewerContext(reviewerId);
      if (context.ok === false) return context;
      const records = await deps.repository.list(context.data);
      return done({ storage: await deps.storage.status(), members: await Promise.all(records.map(summaryOf)) });
    },

    async reviewDetail(reviewerId: string, userId: string): Promise<MemberPhotosResult<MemberPhotosReviewDetail>> {
      const context = await reviewerContext(reviewerId);
      return context.ok === true ? detail(context.data, userId) : context;
    },

    /** Seule la version demandée est servie : une fiche périmée n'affiche jamais la photo qui l'a remplacée. */
    async reviewFile(reviewerId: string, userId: string, rawSlot: unknown, version: unknown): Promise<Buffer | null> {
      const context = await reviewerContext(reviewerId);
      const slot = parseSlot(rawSlot);
      if (context.ok === false || slot === null || typeof version !== 'string') return null;
      const record = await deps.repository.find(context.data, userId);
      const photo = record?.photos.find(candidate => candidate.slot === slot);
      return record && photo && photoVersion(photo) === version ? deps.storage.read(refOf(record, photo)) : null;
    },

    async decide(reviewerId: string, userId: string, body: unknown): Promise<MemberPhotosResult<MemberPhotosReviewDetail>> {
      const context = await reviewerContext(reviewerId);
      if (context.ok === false) return context;
      const { decision, generation, revision } = (body ?? {}) as { decision?: unknown; generation?: unknown; revision?: unknown };
      if ((decision !== 'approve' && decision !== 'reject') || typeof generation !== 'string' || typeof revision !== 'number' || !Number.isInteger(revision)) {
        return fail(400, 'Décision illisible');
      }

      const record = await deps.repository.find(context.data, userId);
      if (!record) return fail(404, 'Aucune photo pour ce membre');
      if (record.generation !== generation || record.revision !== revision) return fail(409, CHANGED);
      if (decision === 'approve' && record.photos.length < MEMBER_PHOTOS_MIN_FOR_REVIEW) {
        return fail(422, `Au moins ${MEMBER_PHOTOS_MIN_FOR_REVIEW} photos avant de valider`);
      }

      const status = decision === 'approve' ? 'approved' : 'rejected';
      const saved = await deps.repository.review(context.data, userId, { generation, revision }, { status, revision, reviewerId, reviewedAt: deps.now() });
      if (!saved) return fail(409, CHANGED);
      await deps.log.info(`Photos de ${mention(userId)} ${status === 'approved' ? 'validées' : 'refusées'} par ${mention(reviewerId)}.`, 'Mes photos · validation');
      return detail(context.data, userId);
    },
  };
}

export type MemberPhotosService = ReturnType<typeof memberPhotosService>;
