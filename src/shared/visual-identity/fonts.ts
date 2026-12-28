import { readFileSync } from 'node:fs';
import path from 'node:path';

export const BODY_FONT = 'Roboto';
export const DISPLAY_FONT = 'Anton';
export const DISPLAY_FONT_FILE = 'Anton-Regular.ttf';
export const MONO_FONT = 'DejaVu Sans Mono';
export const MONO_FONT_FILE = 'DejaVuSansMono.ttf';

export type FontWeight = 400 | 700 | 900;

export const BODY_FONT_FILES: { weight: FontWeight; file: string }[] = [
  { weight: 400, file: 'Roboto-Regular.ttf' },
  { weight: 700, file: 'Roboto-Bold.ttf' },
  { weight: 900, file: 'Roboto-Black.ttf' },
];

export const fontPath = (file: string) => path.join(process.cwd(), 'assets/fonts', file);

let files: { name: string; weight: FontWeight; data: Buffer }[] | null = null;

export function ridgeFontFiles(): { name: string; weight: FontWeight; data: Buffer }[] {
  files ??= [
    ...BODY_FONT_FILES.map(({ weight, file }) => ({ name: BODY_FONT, weight, data: readFileSync(fontPath(file)) })),
    { name: DISPLAY_FONT, weight: 400, data: readFileSync(fontPath(DISPLAY_FONT_FILE)) },
    { name: MONO_FONT, weight: 400, data: readFileSync(fontPath(MONO_FONT_FILE)) },
  ];
  return files;
}
