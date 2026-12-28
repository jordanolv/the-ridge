import { createCanvas, GlobalFonts, type SKRSContext2D } from '@napi-rs/canvas';
import { BODY_FONT, BODY_FONT_FILES, DISPLAY_FONT, DISPLAY_FONT_FILE, fontPath, MONO_FONT, MONO_FONT_FILE, ridgeFontFiles, type FontWeight } from '../../../../../shared/visual-identity/fonts';

export const FONT_FAMILY = BODY_FONT;
export type { FontWeight };

export const fontFiles = ridgeFontFiles;

let measureContext: SKRSContext2D | null = null;

/** Mêmes fichiers que le rendu, pour que la mesure lui corresponde. */
export function measureText(content: string, size: number, weight: FontWeight = 400, family: string = FONT_FAMILY): number {
  if (!measureContext) {
    for (const { file } of BODY_FONT_FILES) GlobalFonts.registerFromPath(fontPath(file), FONT_FAMILY);
    GlobalFonts.registerFromPath(fontPath(DISPLAY_FONT_FILE), DISPLAY_FONT);
    GlobalFonts.registerFromPath(fontPath(MONO_FONT_FILE), MONO_FONT);
    measureContext = createCanvas(1, 1).getContext('2d');
  }
  measureContext.font = `${weight} ${size}px "${family}"`;
  return measureContext.measureText(content).width;
}
