import { EXPEDITION_TIER_CONFIG, FRAGMENTS_PER_EXPEDITION, RARITY_CONFIG } from '../../../../../../peak-hunters/constants/peak-hunters.constants';
import { card } from '../components/card';
import { MUTED, SHRINK_TO_FIT, SOFT, titledPanel } from '../components/panel';
import { meter } from '../components/progress-bar';
import { ranking } from '../components/ranking';
import { thumbnail } from '../components/thumbnail';
import { RADIUS_2026 } from '../geometry';
import { defineTabLook } from '../look';
import { box, image, text, type CardNode } from '../../../engine/elements';
import { formatNumber, plural } from '../../../engine/format';
import { grid, hex, PANELS, type PeakHuntersData } from '../../../tabs/peak-hunters.tab';

const LAYOUT = { id: 'peak-hunters', panels: Object.values(PANELS), radius: RADIUS_2026 };

function rarityRow(row: PeakHuntersData['byRarity'][number]): CardNode {
  const { label, color } = RARITY_CONFIG[row.rarity];
  return box(
    { alignItems: 'center', gap: 14 },
    row.icon ? image(row.icon, { width: 28, height: 28 }) : box({ width: 28 }),
    text({ width: 110, fontSize: 18, color: SOFT }, label),
    meter(row.total > 0 ? row.owned / row.total : 0, hex(color), 12),
    text({ width: 82, fontSize: 18, fontWeight: 700, color: 'white', textAlign: 'right' }, `${row.owned}/${row.total}`),
  );
}

export const peakHuntersLook2026 = defineTabLook<PeakHuntersData>({
  layout: LAYOUT,

  build(data, theme) {
    const { style } = theme;
    const progress = data.total > 0 ? data.owned / data.total : 0;
    const showcaseWidth = (PANELS.showcase.width - 56 - 2 * 16) / 3;
    const missingWidth = (PANELS.missing.width - 56 - 16) / 2;
    const opened = data.tiers.reduce((total, t) => total + t.opened, 0);
    const missingCount = data.byRarity.map(r => ({ ...r, left: r.total - r.owned })).filter(r => r.left > 0);

    return card(
      theme,
      LAYOUT,
      titledPanel(
        PANELS.collection,
        style,
        '⛰️ Collection',
        box(
          { alignItems: 'baseline', gap: 12 },
          text({ fontSize: 64, fontWeight: 900, color: 'white' }, formatNumber(data.owned)),
          text({ fontSize: 26, color: MUTED }, `/ ${data.total}`),
          text({ marginLeft: 'auto', fontSize: 30, fontWeight: 900, color: style.accent }, `${Math.round(progress * 100)} %`),
        ),
        box({ flexDirection: 'column', gap: 18, marginTop: 'auto', marginBottom: 'auto' }, ...data.byRarity.map(rarityRow)),
      ),

      titledPanel(
        PANELS.ranking,
        style,
        '🏆 Classement des grimpeurs',
        data.ranking.rank === null
          ? text({ fontSize: 19, color: MUTED }, 'Pas encore classé : débloque ta première montagne.')
          : box(
              { flexDirection: 'column', gap: 14 },
              text({ fontSize: 19, color: MUTED }, `#${data.ranking.rank} sur ${plural(data.ranking.players, 'grimpeur')}`),
              ranking(data.ranking.rows, PANELS.ranking.width - 56, style.accent),
            ),
      ),

      titledPanel(
        PANELS.showcase,
        style,
        '✨ Vitrine — tes plus beaux sommets',
        data.showcase.length === 0
          ? text({ fontSize: 19, color: MUTED }, 'Aucune montagne pour l’instant : lance une expédition avec /peak-hunters.')
          : grid(data.showcase.map(t => thumbnail(t, showcaseWidth, 150)), 3, 16),
      ),

      titledPanel(
        PANELS.missing,
        style,
        '🔭 À découvrir',
        grid(data.missing.map(t => thumbnail(t, missingWidth, 110)), 2, 16),
        text(
          { marginTop: 'auto', fontSize: 16, color: MUTED, ...SHRINK_TO_FIT },
          missingCount.length === 0 ? 'Collection complète, chapeau !' : `Il te manque ${missingCount.map(r => `${r.left} ${RARITY_CONFIG[r.rarity].label.toLowerCase()}${r.left > 1 ? 's' : ''}`).join(', ')}`,
        ),
      ),

      titledPanel(
        PANELS.inventory,
        style,
        '🎒 Inventaire',
        box(
          { flexDirection: 'column', gap: 12 },
          box(
            { fontSize: 14, color: MUTED },
            box({ flexGrow: 1 }),
            text({ width: 90, textAlign: 'right' }, 'Expéditions'),
            text({ width: 60, textAlign: 'right' }, 'Packs'),
          ),
          ...data.tiers.map(t =>
            box(
              { alignItems: 'center', gap: 10 },
              t.icon ? image(t.icon, { width: 26, height: 26 }) : box({ width: 26 }),
              text({ fontSize: 18, color: SOFT, flexGrow: 1 }, EXPEDITION_TIER_CONFIG[t.tier].label),
              text({ width: 90, textAlign: 'right', fontSize: 18, fontWeight: 700, color: 'white' }, formatNumber(t.tickets)),
              text({ width: 60, textAlign: 'right', fontSize: 18, fontWeight: 700, color: 'white' }, formatNumber(t.packs)),
            ),
          ),
        ),
        box(
          { flexDirection: 'column', gap: 8, marginTop: 'auto' },
          box(
            { justifyContent: 'space-between', fontSize: 16 },
            text({ color: MUTED }, '🧩 Fragments'),
            text({ color: SOFT, fontWeight: 700 }, `${data.fragments} / ${FRAGMENTS_PER_EXPEDITION}`),
          ),
          meter(data.fragments / FRAGMENTS_PER_EXPEDITION, style.accent, 10),
          text({ fontSize: 16, color: MUTED }, `${plural(opened, 'expédition')} ouverte${opened > 1 ? 's' : ''}`),
        ),
      ),
    );
  },
});
