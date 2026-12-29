export type Orientation = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export interface DetachedOrientation {
  data: Buffer;
  orientation: Orientation;
}

const APP1 = 0xe1;
const START_OF_SCAN = 0xda;
const STANDALONE_MARKERS = new Set([0x01, 0xd0, 0xd1, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7]);
const ORIENTATION_TAG = 0x0112;
const SHORT = 3;
const EXIF_HEADER = Buffer.from('Exif\0\0', 'latin1');

const isOrientation = (value: number): value is Orientation => Number.isInteger(value) && value >= 1 && value <= 8;

function exifOrientation(tiff: Buffer): Orientation | null {
  if (tiff.length < 8) return null;
  const order = tiff.toString('latin1', 0, 2);
  if (order !== 'II' && order !== 'MM') return null;
  const little = order === 'II';
  const u16 = (at: number) => (little ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at));
  const u32 = (at: number) => (little ? tiff.readUInt32LE(at) : tiff.readUInt32BE(at));
  if (u16(2) !== 42) return null;
  const directory = u32(4);
  if (directory + 2 > tiff.length) return null;
  const entries = u16(directory);
  for (let index = 0; index < entries; index += 1) {
    const entry = directory + 2 + index * 12;
    if (entry + 12 > tiff.length) return null;
    if (u16(entry) !== ORIENTATION_TAG) continue;
    if (u16(entry + 2) !== SHORT || u32(entry + 4) !== 1) return null;
    const value = u16(entry + 8);
    return isOrientation(value) ? value : null;
  }
  return null;
}

/**
 * Retire les segments APP1 (EXIF, XMP) et rend l'orientation EXIF, à appliquer après réduction : Skia la pose à pleine
 * résolution, 4 à 5 fois plus lentement et avec 2 fois plus de mémoire qu'un décodage droit (photo de téléphone en
 * portrait). Structure inattendue : fichier rendu tel quel, Skia l'oriente comme avant.
 */
export function detachJpegOrientation(data: Buffer): DetachedOrientation {
  const untouched: DetachedOrientation = { data, orientation: 1 };
  if (data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8) return untouched;

  const kept: Buffer[] = [data.subarray(0, 2)];
  let orientation: Orientation | null = null;
  let removed = false;
  let offset = 2;
  while (offset + 4 <= data.length) {
    if (data[offset] !== 0xff) return untouched;
    const marker = data[offset + 1];
    if (marker === 0xff) {
      offset += 1;
      continue;
    }
    if (STANDALONE_MARKERS.has(marker)) {
      kept.push(data.subarray(offset, offset + 2));
      offset += 2;
      continue;
    }
    if (marker === START_OF_SCAN) {
      kept.push(data.subarray(offset));
      return removed ? { data: Buffer.concat(kept), orientation: orientation ?? 1 } : { data, orientation: orientation ?? 1 };
    }
    const length = data.readUInt16BE(offset + 2);
    const end = offset + 2 + length;
    if (length < 2 || end > data.length) return untouched;
    if (marker === APP1) {
      removed = true;
      const payload = data.subarray(offset + 4, end);
      if (orientation === null && payload.subarray(0, EXIF_HEADER.length).equals(EXIF_HEADER)) {
        orientation = exifOrientation(payload.subarray(EXIF_HEADER.length));
      }
    } else {
      kept.push(data.subarray(offset, end));
    }
    offset = end;
  }
  return untouched;
}

export type Transform = [number, number, number, number, number, number];

/** Matrice `setTransform` qui dessine une image stockée en `width` × `height` dans le sens voulu par son orientation EXIF. */
export function orientationTransform(orientation: Orientation, width: number, height: number): Transform {
  switch (orientation) {
    case 2:
      return [-1, 0, 0, 1, width, 0];
    case 3:
      return [-1, 0, 0, -1, width, height];
    case 4:
      return [1, 0, 0, -1, 0, height];
    case 5:
      return [0, 1, 1, 0, 0, 0];
    case 6:
      return [0, 1, -1, 0, height, 0];
    case 7:
      return [0, -1, -1, 0, height, width];
    case 8:
      return [0, -1, 1, 0, 0, width];
    default:
      return [1, 0, 0, 1, 0, 0];
  }
}

export const swapsAxes = (orientation: Orientation) => orientation >= 5;
