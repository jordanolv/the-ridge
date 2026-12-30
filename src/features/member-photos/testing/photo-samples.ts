import { mkdtempSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import { exifSegment, withSegments } from '../../../shared/images/testing/jpeg-samples';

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
export const sampleJpegWithGps = (width: number, height: number) => withSegments(samplePhoto(width, height, 'jpeg'), exifSegment(6));

const QUADRANT_COLORS = ['#e02020', '#20c040', '#2040e0', '#f0d020'] as const;

/** Quatre quarts de couleurs différentes (haut-gauche, haut-droit, bas-gauche, bas-droit) : l'orientation se lit aux coins. */
export function quadrantJpeg(width: number, height: number): Buffer {
  const canvas = createCanvas(width, height);
  const context = canvas.getContext('2d');
  QUADRANT_COLORS.forEach((color, index) => {
    context.fillStyle = color;
    context.fillRect((index % 2) * (width / 2), Math.floor(index / 2) * (height / 2), width / 2, height / 2);
  });
  return canvas.toBuffer('image/jpeg');
}

export const photoFixture = (name: string) => readFileSync(path.join(__dirname, 'fixtures', name));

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
