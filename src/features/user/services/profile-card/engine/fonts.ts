import { createCanvas, GlobalFonts, type SKRSContext2D } from '@napi-rs/canvas';
import { BODY_FONT, BODY_FONT_FILES, fontPath, ridgeFontFiles, type FontWeight } from '../../../../../shared/visual-identity/fonts';

export const FONT_FAMILY = BODY_FONT;
export type { FontWeight };

export const fontFiles = ridgeFontFiles;

let measureContext: SKRSContext2D | null = null;

/** Mêmes fichiers que le rendu, pour que la mesure lui corresponde. */
export function measureText(content: string, size: number, weight: FontWeight = 400): number {
  if (!measureContext) {
    for (const { file } of BODY_FONT_FILES) GlobalFonts.registerFromPath(fontPath(file), FONT_FAMILY);
    measureContext = createCanvas(1, 1).getContext('2d');
  }
  measureContext.font = `${weight} ${size}px ${FONT_FAMILY}`;
  return measureContext.measureText(content).width;
}
