import { createCanvas, loadImage, type Image } from '@napi-rs/canvas';
import { TCG_IMAGE_MAX_BYTES } from '../tcg.types';
import { TCG_ILLUSTRATION_PHOTO_MAX_BYTES, TCG_ILLUSTRATION_PHOTO_MAX_SIDE } from '../tcg-illustration.types';
import { sniffImageType } from './tcg-image.validation';

export interface TcgIllustrationImage {
  data: Buffer;
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
  width: number;
  height: number;
}

export type TcgIllustrationImageResult = { ok: true; image: TcgIllustrationImage } | { ok: false; status: 400 | 413 | 415; error: string };

export interface TcgIllustrationImages {
  /** Réencode une photo ou une référence : EXIF (GPS compris) retiré, orientation appliquée, côté réduit à 1536 px. */
  normalizeReference(data: Buffer | null | undefined): Promise<TcgIllustrationImageResult>;
  inspect(data: Buffer): Promise<TcgIllustrationImageResult>;
  /** Convertit une illustration validée en WebP sous la limite des illustrations de carte (2 Mo). */
  toCardAsset(data: Buffer): Promise<TcgIllustrationImageResult>;
}

const UNREADABLE = { ok: false as const, status: 415 as const, error: 'Image illisible : PNG, JPEG ou WebP uniquement' };

async function decode(data: Buffer): Promise<Image | null> {
  if (!sniffImageType(data)) return null;
  try {
    const image = await loadImage(data);
    return image.width > 0 && image.height > 0 ? image : null;
  } catch {
    return null;
  }
}

function draw(image: Image, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const canvas = createCanvas(width, height);
  canvas.getContext('2d').drawImage(image, 0, 0, width, height);
  return { canvas, width, height };
}

const CARD_QUALITIES = [90, 82, 74, 66, 58];

export const tcgIllustrationImages: TcgIllustrationImages = {
  async normalizeReference(data) {
    if (!data || data.length === 0) return { ok: false, status: 400, error: 'Fichier vide' };
    if (data.length > TCG_ILLUSTRATION_PHOTO_MAX_BYTES) return { ok: false, status: 413, error: 'Photo trop lourde (10 Mo maximum)' };
    const image = await decode(data);
    if (!image) return UNREADABLE;
    const { canvas, width, height } = draw(image, TCG_ILLUSTRATION_PHOTO_MAX_SIDE);
    return { ok: true, image: { data: await canvas.encode('jpeg', 90), contentType: 'image/jpeg', width, height } };
  },

  async inspect(data) {
    const type = sniffImageType(data);
    const image = await decode(data);
    if (!type || !image) return UNREADABLE;
    return { ok: true, image: { data, contentType: type, width: image.width, height: image.height } };
  },

  async toCardAsset(data) {
    const image = await decode(data);
    if (!image) return UNREADABLE;
    for (const maxSide of [2048, 1536]) {
      const { canvas, width, height } = draw(image, maxSide);
      for (const quality of CARD_QUALITIES) {
        const encoded = await canvas.encode('webp', quality);
        if (encoded.length <= TCG_IMAGE_MAX_BYTES) return { ok: true, image: { data: encoded, contentType: 'image/webp', width, height } };
      }
    }
    return { ok: false, status: 413, error: 'Illustration trop lourde même compressée' };
  },
};
