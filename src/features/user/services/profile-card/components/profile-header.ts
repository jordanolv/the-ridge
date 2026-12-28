import { feltArrow, feltRing, splatter, svg } from '../../../../../shared/visual-identity/marks';
import { display, SLANT, stuck } from '../../../../../shared/visual-identity/nodes';
import { box, image, text, type CardNode } from '../engine/elements';
import { sanitizeText, truncateToWidth } from '../engine/text';
import { MUTED, SHRINK_TO_FIT } from './panel';

const AVATAR = 176;
const MARKS_WIDTH = AVATAR + 150;
const MARKS_HEIGHT = AVATAR + 36;

const marks = svg(
  MARKS_WIDTH,
  MARKS_HEIGHT,
  feltRing(MARKS_WIDTH / 2, MARKS_HEIGHT / 2, AVATAR * 0.66, AVATAR * 0.55, 7)
    + feltArrow([10, 30], [50, 62], 0.3, 4.5)
    + feltArrow([MARKS_WIDTH - 8, MARKS_HEIGHT - 26], [MARKS_WIDTH - 36, MARKS_HEIGHT - 70], 0.35, 4.5)
    + splatter(MARKS_WIDTH - 30, 24, 5, 20),
);

/** Avatar entouré au feutre comme le sommet des bannières, pseudo en grande condensée penchée. */
export function profileHeader(avatar: Buffer, pseudo: string, bio: string, width: number): CardNode {
  return box(
    { flexDirection: 'column', alignItems: 'center', width },
    box(
      { position: 'relative', width: MARKS_WIDTH, height: MARKS_HEIGHT, alignItems: 'center', justifyContent: 'center' },
      image(avatar, { width: AVATAR, height: AVATAR, borderRadius: '50%', objectFit: 'cover', ...stuck(4, 'currentColor', 3) }),
      image(marks, { position: 'absolute', left: 0, top: 0, width: MARKS_WIDTH, height: MARKS_HEIGHT }),
    ),
    text(
      { ...display(54, { lineHeight: 1.08 }), width, textAlign: 'center', transform: SLANT, ...SHRINK_TO_FIT },
      sanitizeText(pseudo),
    ),
    text({ width, fontSize: 19, ...MUTED, textAlign: 'center', whiteSpace: 'nowrap' }, truncateToWidth(sanitizeText(bio), width, 19, 400)),
  );
}
