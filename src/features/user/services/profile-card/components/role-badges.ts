import { SLANT } from '../../../../../shared/visual-identity/nodes';
import { box, text, type CardNode } from '../engine/elements';
import { measureText } from '../engine/fonts';
import { cleanRoleName } from '../engine/text';

const CHIP = { height: 34, fontSize: 16, gap: 8, square: 8, paddingX: 14 };
const SLANT_ALLOWANCE = 6;

const chipWidth = (label: string, square: boolean) =>
  CHIP.paddingX * 2 + (square ? CHIP.square + 9 : 0) + measureText(label, CHIP.fontSize) + SLANT_ALLOWANCE + 2;

const overflowLabel = (hidden: number) => `+${hidden}`;

/** Répartit les puces en lignes comme le fera flex-wrap, en gardant la place de « +N » si tout ne tient pas. */
function fitRoles(names: string[], maxWidth: number, maxRows: number): number {
  const widths = names.map(name => chipWidth(name, true));
  const fits = (count: number) => {
    const items = count < names.length ? [...widths.slice(0, count), chipWidth(overflowLabel(names.length - count), false)] : widths;
    let rows = 1;
    let rowWidth = 0;
    for (const width of items) {
      if (rowWidth > 0 && rowWidth + CHIP.gap + width > maxWidth) {
        if (++rows > maxRows) return false;
        rowWidth = 0;
      }
      rowWidth += (rowWidth > 0 ? CHIP.gap : 0) + width;
    }
    return true;
  };
  let count = names.length;
  while (count > 0 && !fits(count)) count--;
  return count;
}

function chip(label: string, color: string | null, frame: string): CardNode {
  return box(
    { alignItems: 'center', height: CHIP.height, padding: `0 ${CHIP.paddingX}px`, border: `1px solid ${frame}`, transform: SLANT, flexShrink: 0 },
    color !== null && box({ width: CHIP.square, height: CHIP.square, marginRight: 9, backgroundColor: color, flexShrink: 0 }),
    text({ fontSize: CHIP.fontSize, whiteSpace: 'nowrap' }, label),
  );
}

export function roleBadges(roles: { name: string; color: string }[], width: number, maxRows: number, accent: string, frame: string): CardNode {
  const named = roles.map(r => ({ ...r, name: cleanRoleName(r.name) })).filter(r => r.name);
  if (named.length === 0) return text({ fontSize: 18, opacity: 0.62 }, 'Aucun rôle pour l’instant.');

  const shown = named.slice(0, fitRoles(named.map(r => r.name), width, maxRows));
  const hidden = named.length - shown.length;
  const swatch = (color: string) => (color === '#000000' ? accent : color);

  return box(
    { flexWrap: 'wrap', gap: CHIP.gap, rowGap: CHIP.gap, width },
    ...shown.map(role => chip(role.name, swatch(role.color), frame)),
    hidden > 0 && chip(overflowLabel(hidden), null, frame),
  );
}
