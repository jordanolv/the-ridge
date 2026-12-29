import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCanvas } from '@napi-rs/canvas';

export function samplePhoto(width = 800, height = 1000, format: 'jpeg' | 'png' | 'webp' = 'jpeg'): Buffer {
  const canvas = createCanvas(width, height);
  const context = canvas.getContext('2d');
  context.fillStyle = '#4db2f0';
  context.fillRect(0, 0, width, height);
  context.fillStyle = '#16212f';
  context.beginPath();
  context.arc(width / 2, height / 2.5, Math.min(width, height) / 4, 0, Math.PI * 2);
  context.fill();
  return canvas.toBuffer(format === 'jpeg' ? 'image/jpeg' : format === 'png' ? 'image/png' : 'image/webp');
}

/** Un JPEG dont le segment EXIF déclare une rotation de 90° et porte une fausse position GPS. */
export function sampleJpegWithGps(width: number, height: number): Buffer {
  const jpeg = samplePhoto(width, height, 'jpeg');
  const tiff = Buffer.from([0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0]);
  const payload = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff, Buffer.from('GPS-FICTIF-45.83N-6.86E')]);
  const segment = Buffer.concat([Buffer.from([0xff, 0xe1, (payload.length + 2) >> 8, (payload.length + 2) & 255]), payload]);
  return Buffer.concat([jpeg.subarray(0, 2), segment, jpeg.subarray(2)]);
}

/** En-tête PNG qui annonce des dimensions démesurées, sans les pixels : rien ne doit tenter de la décoder. */
export function pngHeaderClaiming(width: number, height: number): Buffer {
  const header = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(header, 0);
  header.writeUInt32BE(13, 8);
  header.write('IHDR', 12, 'latin1');
  header.writeUInt32BE(width, 16);
  header.writeUInt32BE(height, 20);
  return header;
}

export const temporaryPhotosRoot = () => mkdtempSync(path.join(os.tmpdir(), 'the-ridge-photos-test-'));
