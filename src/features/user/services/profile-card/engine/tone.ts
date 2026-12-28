import { INK, inkOn, rgba } from '../../../../../shared/visual-identity/palette';
import type { ThemeStyle } from './theme-config';

export interface Tone {
  ink: string;
  muted: string;
  frame: string;
  line: string;
  track: string;
  onAccent: string;
}

export function toneOf(style: ThemeStyle): Tone {
  const ink = inkOn(style.panelColor);
  return {
    ink,
    muted: rgba(ink, 0.62),
    frame: rgba(ink, 0.3),
    line: rgba(ink, 0.16),
    track: rgba(ink, 0.13),
    onAccent: inkOn(style.accent) === INK ? INK : '#FFFFFF',
  };
}
