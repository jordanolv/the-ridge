import { TCG_IMAGE_MAX_BYTES, type TcgImageType } from '../tcg.types';

export type TcgImageCheck =
  | { ok: true; contentType: TcgImageType }
  | { ok: false; status: 400 | 413 | 415; error: string };

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_SIGNATURE = [0xff, 0xd8, 0xff];

const startsWith = (data: Buffer, bytes: number[], offset = 0) =>
  data.length >= offset + bytes.length && bytes.every((byte, index) => data[offset + index] === byte);

const ascii = (data: Buffer, start: number, end: number) => data.subarray(start, end).toString('latin1');

export function sniffImageType(data: Buffer): TcgImageType | null {
  if (startsWith(data, PNG_SIGNATURE)) return 'image/png';
  if (startsWith(data, JPEG_SIGNATURE)) return 'image/jpeg';
  if (data.length >= 16 && ascii(data, 0, 4) === 'RIFF' && ascii(data, 8, 12) === 'WEBP' && ascii(data, 12, 15) === 'VP8') return 'image/webp';
  return null;
}

/** Le type est lu dans les octets, jamais dans l'en-tête ou le nom du fichier : un SVG ou du HTML déguisé reste refusé. */
export function checkTcgImage(data: Buffer | null | undefined): TcgImageCheck {
  if (!data || data.length === 0) return { ok: false, status: 400, error: 'Fichier vide' };
  if (data.length > TCG_IMAGE_MAX_BYTES) return { ok: false, status: 413, error: 'Image trop lourde (2 Mo maximum)' };
  const contentType = sniffImageType(data);
  if (!contentType) return { ok: false, status: 415, error: 'Format refusé : PNG, JPEG ou WebP uniquement' };
  return { ok: true, contentType };
}
