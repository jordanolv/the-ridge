import { display, SLANT } from '../../../../../shared/visual-identity/nodes';
import { INK, MEDALS } from '../../../../../shared/visual-identity/palette';
import { box, rgba, text, type CardNode } from '../engine/elements';
import { formatNumber } from '../engine/format';
import { sanitizeText, truncateToWidth } from '../engine/text';
import { MUTED, SOFT } from './panel';

export interface RankingRow {
  rank: number;
  name: string;
  value: string;
  highlighted: boolean;
}

function place(rank: number): CardNode {
  const medal = MEDALS[rank - 1];
  return box(
    { width: 44, height: 28, flexShrink: 0, alignItems: 'center', justifyContent: 'center', transform: SLANT, ...(medal ? { backgroundColor: medal } : {}) },
    text({ ...display(17), ...(medal ? { color: INK } : MUTED) }, `#${rank}`),
  );
}

export function ranking(rows: RankingRow[], width: number, accent: string): CardNode {
  const nameWidth = width - 190;
  return box(
    { flexDirection: 'column', gap: 6, width },
    ...rows.map(row =>
      box(
        {
          alignItems: 'center',
          height: 40,
          padding: '0 14px',
          gap: 14,
          backgroundColor: row.highlighted ? rgba(accent, 0.22) : 'transparent',
          borderLeft: `4px solid ${row.highlighted ? accent : 'transparent'}`,
        },
        place(row.rank),
        text({ flexGrow: 1, fontSize: 18, fontWeight: row.highlighted ? 700 : 400, ...SOFT, whiteSpace: 'nowrap' }, truncateToWidth(sanitizeText(row.name), nameWidth, 18, row.highlighted ? 700 : 400)),
        text({ ...display(21) }, row.value),
      ),
    ),
  );
}

/** « #12 sur 340 » : la position d'un joueur dans un classement. */
export function rankLine(label: string, rank: number | null, total: number, detail?: string): CardNode {
  return box(
    { alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
    text({ fontSize: 19, ...SOFT }, label),
    box(
      { alignItems: 'baseline', gap: 8 },
      detail !== undefined && text({ fontSize: 16, ...MUTED }, detail),
      text({ ...display(26) }, rank === null ? '—' : `#${formatNumber(rank)}`),
      text({ fontSize: 16, ...MUTED }, `/ ${formatNumber(total)}`),
    ),
  );
}
