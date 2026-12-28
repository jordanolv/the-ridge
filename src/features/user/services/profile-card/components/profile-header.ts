import { DISPLAY_FONT } from '../../../../../shared/visual-identity/fonts';
import { feltUnderline, svg } from '../../../../../shared/visual-identity/marks';
import { display, SLANT } from '../../../../../shared/visual-identity/nodes';
import { box, image, text, type CardNode } from '../engine/elements';
import { measureText } from '../engine/fonts';
import { sanitizeText } from '../engine/text';

const SLANT_OVERHANG = 0.1;

/** Pseudo géant penché suivi du point bleu, souligné au feutre : il rétrécit pour tenir, jamais tronqué. */
export function giantName(pseudo: string, maxWidth: number, maxSize: number, accent: string, underline = true): CardNode {
  const label = sanitizeText(pseudo).toLocaleUpperCase('fr-FR') || '?';
  const natural = measureText(`${label}.`, maxSize, 400, DISPLAY_FONT) * (1 + SLANT_OVERHANG);
  const size = Math.max(40, Math.floor(maxSize * Math.min(1, maxWidth / natural)));
  const nameWidth = Math.min(maxWidth, (natural * size) / maxSize);
  const lineWidth = Math.round(Math.min(nameWidth * 0.84, 640));

  return box(
    { flexDirection: 'column', width: maxWidth },
    box(
      { alignItems: 'flex-end', width: maxWidth, transform: SLANT, paddingLeft: Math.round(size * 0.06) },
      text({ ...display(size, { lineHeight: 0.98 }), whiteSpace: 'nowrap', textFit: 'shrink', flexShrink: 1, minWidth: 0 }, label),
      text({ ...display(size, { lineHeight: 0.98 }), color: accent, flexShrink: 0 }, '.'),
    ),
    underline && image(svg(lineWidth + 8, 26, feltUnderline(lineWidth + 8, label.length, 5, accent)), { width: lineWidth + 8, height: 26, marginTop: Math.round(size * 0.02) }),
  );
}

/** Avatar carré à filet bleu, comme la maquette du rang. */
export function avatarSquare(avatar: Buffer, size: number, accent: string): CardNode {
  return box(
    { width: size, height: size, flexShrink: 0, borderLeft: `4px solid ${accent}`, overflow: 'hidden' },
    image(avatar, { width: size - 4, height: size, objectFit: 'cover' }),
  );
}
