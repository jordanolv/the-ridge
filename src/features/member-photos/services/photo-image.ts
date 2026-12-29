import { createCanvas, loadImage, type Image } from '@napi-rs/canvas';
import { readImageSize, sniffImageType } from '../../../shared/images/image-probe';
import {
  MEMBER_PHOTO_MAX_BYTES,
  MEMBER_PHOTO_MAX_PIXELS,
  MEMBER_PHOTO_MAX_SIDE,
  MEMBER_PHOTO_MIN_SIDE,
  MEMBER_PHOTO_STORED_SIDE,
  type MemberPhotosResult,
} from '../member-photos.types';

export interface SanitizedPhoto {
  data: Buffer;
  width: number;
  height: number;
}

export type PhotoSanitizer = (data: Buffer | null) => Promise<MemberPhotosResult<SanitizedPhoto>>;

const MAX_PARALLEL_DECODES = 2;
let decoding = 0;
const waiting: (() => void)[] = [];

/** Un décodage alloue largeur × hauteur × 4 octets : on en garde deux à la fois, les autres attendent leur tour. */
async function withDecodeSlot<T>(work: () => Promise<T>): Promise<T> {
  if (decoding >= MAX_PARALLEL_DECODES) await new Promise<void>(resolve => waiting.push(resolve));
  decoding += 1;
  try {
    return await work();
  } finally {
    decoding -= 1;
    waiting.shift()?.();
  }
}

async function decode(data: Buffer): Promise<Image | null> {
  try {
    const image = await loadImage(data);
    return image.width > 0 && image.height > 0 ? image : null;
  } catch {
    return null;
  }
}

const refuse = (status: 400 | 413 | 415 | 422, error: string) => ({ ok: false as const, status, error });

/** Décodée puis redessinée en JPEG : EXIF, GPS et profils retirés, orientation appliquée, côté réduit à 2048 px. */
export const sanitizeMemberPhoto: PhotoSanitizer = async data => {
  if (!data || data.length === 0) return refuse(400, 'Fichier vide');
  if (data.length > MEMBER_PHOTO_MAX_BYTES) return refuse(413, 'Photo trop lourde : 10 Mo au maximum');
  if (!sniffImageType(data)) return refuse(415, 'Format refusé : JPEG, PNG ou WebP uniquement');

  const declared = readImageSize(data);
  if (!declared || declared.width === 0 || declared.height === 0) return refuse(415, 'Photo illisible : essaie une autre image');
  if (Math.max(declared.width, declared.height) > MEMBER_PHOTO_MAX_SIDE || declared.width * declared.height > MEMBER_PHOTO_MAX_PIXELS) {
    return refuse(413, 'Photo trop grande : 50 mégapixels au maximum');
  }
  if (Math.min(declared.width, declared.height) < MEMBER_PHOTO_MIN_SIDE) {
    return refuse(422, `Photo trop petite (${declared.width} × ${declared.height} px) : au moins ${MEMBER_PHOTO_MIN_SIDE} px de large et de haut`);
  }

  return withDecodeSlot(async () => {
    const image = await decode(data);
    if (!image) return refuse(415, 'Photo illisible : essaie une autre image');
    const scale = Math.min(1, MEMBER_PHOTO_STORED_SIDE / Math.max(image.width, image.height));
    const width = Math.max(1, Math.round(image.width * scale));
    const height = Math.max(1, Math.round(image.height * scale));
    const canvas = createCanvas(width, height);
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    return { ok: true as const, data: { data: await canvas.encode('jpeg', 90), width, height } };
  });
};
