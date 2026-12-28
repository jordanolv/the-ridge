import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import type { PanelFile } from '../../../shared/discord/panel-messages';
import type { RefugeBannerSource } from '../refuge-scene.types';

export const REFUGE_BANNER_SVG = path.join(process.cwd(), 'assets', 'refuge', 'chalet-crepuscule.svg');

/** Le nom porte l'empreinte du dessin : un nouveau dessin change la signature du panneau, qui est alors réédité. */
export const bannerFileName = (svg: Buffer) => `refuge-chalet-${createHash('sha1').update(svg).digest('hex').slice(0, 10)}.png`;

export async function rasterizeBanner(svg: Buffer): Promise<PanelFile> {
  const image = await loadImage(svg);
  if (!image.width || !image.height) throw new Error('dessin SVG sans dimensions');
  const canvas = createCanvas(image.width, image.height);
  canvas.getContext('2d').drawImage(image, 0, 0);
  return { name: bannerFileName(svg), data: await canvas.encode('png') };
}

export function cachedBanner(load: () => Promise<PanelFile>, onError: (error: unknown) => void): RefugeBannerSource {
  let banner: Promise<PanelFile | null> | null = null;
  return () =>
    (banner ??= load().catch(error => {
      onError(error);
      return null;
    }));
}

export const loadRefugeBanner = async (): Promise<PanelFile> => rasterizeBanner(await readFile(REFUGE_BANNER_SVG));
