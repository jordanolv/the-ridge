import { INK, inkOn, rgba } from '../../../../../shared/visual-identity/palette';
import type { ThemeStyle } from './theme-config';

export interface Tone {
  ink: string;
  muted: string;
  line: string;
  track: string;
  onAccent: string;
}

/** Couleurs du texte et des traits d'un panneau, déduites de sa teinte : un thème foncé passe en encre crème. */
export function toneOf(style: ThemeStyle): Tone {
  const ink = inkOn(style.panelColor);
  return { ink, muted: rgba(ink, 0.58), line: rgba(ink, 0.16), track: rgba(ink, 0.1), onAccent: inkOn(style.accent) === INK ? INK : '#FFFFFF' };
}
