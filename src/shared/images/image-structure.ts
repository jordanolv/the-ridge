import { sniffImageType } from './image-probe';

const MAX_ENTRIES = 24;

const hex = (data: Buffer, length: number) => data.subarray(0, length).toString('hex');
const isChunkName = (name: string) => /^[A-Za-z0-9 ]{4}$/.test(name);

function collapse(names: string[]): string {
  const runs: [string, number][] = [];
  for (const name of names) {
    const last = runs[runs.length - 1];
    if (last && last[0] === name) last[1] += 1;
    else runs.push([name, 1]);
  }
  const listed = runs.slice(0, MAX_ENTRIES).map(([name, count]) => (count > 1 ? `${name}×${count}` : name));
  return runs.length > MAX_ENTRIES ? `${listed.join(',')},…` : listed.join(',');
}

function pngStructure(data: Buffer): string {
  const chunks: string[] = [];
  let offset = 8;
  let ended = false;
  while (offset + 8 <= data.length && chunks.length < 4096) {
    const length = data.readUInt32BE(offset);
    const name = data.toString('latin1', offset + 4, offset + 8);
    if (!isChunkName(name)) {
      chunks.push('?');
      break;
    }
    chunks.push(name);
    offset += 12 + length;
    if (name === 'IEND') {
      ended = true;
      break;
    }
  }
  const header = data.length >= 29 ? `${data[24]} bits, type ${data[25]}, entrelacement ${data[28]}` : 'IHDR incomplet';
  const tail = !ended ? 'sans IEND' : offset < data.length ? `${data.length - offset} o après IEND` : 'fin nette';
  return `${header} ; ${collapse(chunks)} ; ${tail}`;
}

const JPEG_MARKERS: Record<number, string> = { 0xc4: 'DHT', 0xdb: 'DQT', 0xdd: 'DRI', 0xfe: 'COM', 0xda: 'SOS' };
const jpegMarkerName = (marker: number) =>
  JPEG_MARKERS[marker] ??
  (marker >= 0xe0 && marker <= 0xef ? `APP${marker - 0xe0}` : marker >= 0xc0 && marker <= 0xcf ? `SOF${marker - 0xc0}` : marker.toString(16));

function jpegStructure(data: Buffer): string {
  const segments: string[] = [];
  let components = '';
  let offset = 2;
  while (offset + 4 <= data.length && segments.length < 4096) {
    if (data[offset] !== 0xff) {
      segments.push('?');
      break;
    }
    const marker = data[offset + 1];
    if (marker === 0xff) {
      offset += 1;
      continue;
    }
    segments.push(jpegMarkerName(marker));
    if (marker === 0xda) break;
    const length = data.readUInt16BE(offset + 2);
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc && offset + 10 <= data.length) {
      components = `${data[offset + 9]} composantes, ${data[offset + 4]} bits`;
    }
    offset += 2 + length;
  }
  const ending = data.length >= 2 && data[data.length - 2] === 0xff && data[data.length - 1] === 0xd9 ? 'finit par EOI' : 'ne finit pas par EOI';
  return `${components || 'sans SOF lu'} ; ${collapse(segments)} ; ${ending}`;
}

function webpStructure(data: Buffer): string {
  const chunks: string[] = [];
  const riffEnd = 8 + data.readUInt32LE(4);
  let offset = 12;
  while (offset + 8 <= Math.min(riffEnd, data.length) && chunks.length < 4096) {
    const name = data.toString('latin1', offset, offset + 4);
    if (!isChunkName(name)) {
      chunks.push('?');
      break;
    }
    chunks.push(name.trim());
    const size = data.readUInt32LE(offset + 4);
    offset += 8 + size + (size % 2);
  }
  const tail = riffEnd === data.length ? 'taille RIFF exacte' : `taille RIFF ${riffEnd > data.length ? 'au-delà' : 'en deçà'} du fichier (${data.length - riffEnd} o)`;
  return `${collapse(chunks)} ; ${tail}`;
}

/** Forme du fichier pour le journal : signature, en-tête et noms des blocs, jamais leur contenu. */
export function describeImageStructure(data: Buffer): string {
  const magic = hex(data, 12);
  const type = sniffImageType(data);
  try {
    if (type === 'image/png') return `${magic} ; ${pngStructure(data)}`;
    if (type === 'image/jpeg') return `${magic} ; ${jpegStructure(data)}`;
    if (type === 'image/webp') return `${magic} ; ${webpStructure(data)}`;
  } catch {
    return `${magic} ; structure illisible`;
  }
  return magic;
}
