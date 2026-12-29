export type RasterImageType = 'image/png' | 'image/jpeg' | 'image/webp';

export interface ImageSize {
  width: number;
  height: number;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_SIGNATURE = [0xff, 0xd8, 0xff];

const startsWith = (data: Buffer, bytes: number[], offset = 0) =>
  data.length >= offset + bytes.length && bytes.every((byte, index) => data[offset + index] === byte);

const ascii = (data: Buffer, start: number, end: number) => data.subarray(start, end).toString('latin1');

/** Le type est lu dans les octets, jamais dans l'en-tête ou le nom du fichier : un SVG ou du HTML déguisé reste refusé. */
export function sniffImageType(data: Buffer): RasterImageType | null {
  if (startsWith(data, PNG_SIGNATURE)) return 'image/png';
  if (startsWith(data, JPEG_SIGNATURE)) return 'image/jpeg';
  if (data.length >= 16 && ascii(data, 0, 4) === 'RIFF' && ascii(data, 8, 12) === 'WEBP' && ascii(data, 12, 15) === 'VP8') return 'image/webp';
  return null;
}

const HEIF_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1']);
const AVIF_BRANDS = new Set(['avif', 'avis']);

function isoBrands(data: Buffer): string[] {
  if (data.length < 16 || ascii(data, 4, 8) !== 'ftyp') return [];
  const boxEnd = Math.min(data.readUInt32BE(0), data.length, 256);
  const brands = [ascii(data, 8, 12)];
  for (let offset = 16; offset + 4 <= boxEnd; offset += 4) brands.push(ascii(data, offset, offset + 4));
  return brands;
}

/** Nomme un format refusé courant, pour un message plus utile que « format refusé ». */
export function identifyUnsupportedImage(data: Buffer): 'HEIC' | 'AVIF' | 'GIF' | 'BMP' | 'TIFF' | null {
  const brands = isoBrands(data);
  if (brands.some(brand => AVIF_BRANDS.has(brand))) return 'AVIF';
  if (brands.some(brand => HEIF_BRANDS.has(brand))) return 'HEIC';
  if (ascii(data, 0, 4) === 'GIF8') return 'GIF';
  if (ascii(data, 0, 2) === 'BM') return 'BMP';
  if (['II*\0', 'MM\0*'].includes(ascii(data, 0, 4))) return 'TIFF';
  return null;
}

const STANDALONE_JPEG_MARKERS = new Set([0x01, 0xd0, 0xd1, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7]);
const isStartOfFrame = (marker: number) => marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;

function jpegSize(data: Buffer): ImageSize | null {
  let offset = 2;
  while (offset + 4 <= data.length) {
    if (data[offset] !== 0xff) return null;
    const marker = data[offset + 1];
    if (marker === 0xff) {
      offset += 1;
      continue;
    }
    if (STANDALONE_JPEG_MARKERS.has(marker)) {
      offset += 2;
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) return null;
    const length = data.readUInt16BE(offset + 2);
    if (length < 2) return null;
    if (isStartOfFrame(marker)) {
      if (offset + 9 > data.length) return null;
      return { height: data.readUInt16BE(offset + 5), width: data.readUInt16BE(offset + 7) };
    }
    offset += 2 + length;
  }
  return null;
}

function webpSize(data: Buffer): ImageSize | null {
  const chunk = ascii(data, 12, 16);
  if (chunk === 'VP8X' && data.length >= 30) return { width: data.readUIntLE(24, 3) + 1, height: data.readUIntLE(27, 3) + 1 };
  if (chunk === 'VP8L' && data.length >= 25) {
    const bits = data.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  if (chunk === 'VP8 ' && data.length >= 30) return { width: data.readUInt16LE(26) & 0x3fff, height: data.readUInt16LE(28) & 0x3fff };
  return null;
}

/** Dimensions déclarées dans l'en-tête, lues sans décoder : de quoi refuser une image démesurée avant d'allouer ses pixels. */
export function readImageSize(data: Buffer): ImageSize | null {
  const type = sniffImageType(data);
  if (type === 'image/png') return data.length >= 24 ? { width: data.readUInt32BE(16), height: data.readUInt32BE(20) } : null;
  if (type === 'image/jpeg') return jpegSize(data);
  if (type === 'image/webp') return webpSize(data);
  return null;
}
