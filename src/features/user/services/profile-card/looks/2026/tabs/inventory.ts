import { getBranding } from '../../../../../../../shared/config/branding';
import { EXPEDITION_TIER_CONFIG, FRAGMENTS_PER_EXPEDITION, PACK_CARDS } from '../../../../../../peak-hunters/constants/peak-hunters.constants';
import { findItem, formatHex } from '../../../../../../shop/catalog';
import { card } from '../components/card';
import { MUTED, panel, SHRINK_TO_FIT, SOFT, titledPanel } from '../components/panel';
import { meter } from '../components/progress-bar';
import { RADIUS_2026 } from '../geometry';
import { defineTabLook } from '../look';
import { box, text, type CardNode } from '../../../engine/elements';
import { formatNumber, plural } from '../../../engine/format';
import type { ThemeStyle } from '../../../engine/themes';
import { MAX_RENTALS, PANELS, tierIcon, type InventoryData } from '../../../tabs/inventory.tab';

const LAYOUT = { id: 'inventaire', panels: [...PANELS.packs, PANELS.expeditions, PANELS.rentals], radius: RADIUS_2026 };

function packPanel(row: InventoryData['tiers'][number], index: number, style: ThemeStyle): CardNode {
  const { label, color } = EXPEDITION_TIER_CONFIG[row.tier];
  const item = findItem(`pack-${row.tier}`);
  const hasStock = row.packs > 0;

  return panel(
    PANELS.packs[index],
    style,
    { flexDirection: 'column', padding: '24px 28px', gap: 16, overflow: 'hidden' },
    box(
      { alignItems: 'center', gap: 16 },
      tierIcon(row.icon, 56),
      box(
        { flexDirection: 'column', minWidth: 0 },
        text({ fontSize: 28, fontWeight: 800, color: 'white', ...SHRINK_TO_FIT }, `Pack ${label}`),
        text({ fontSize: 17, color: MUTED }, `${PACK_CARDS[row.tier]} cartes`),
      ),
    ),
    box(
      { flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flexGrow: 1 },
      text({ fontSize: 110, fontWeight: 900, color: hasStock ? 'white' : MUTED, lineHeight: 1 }, formatNumber(row.packs)),
      text({ fontSize: 19, color: MUTED }, hasStock ? 'prêt à ouvrir' : 'aucun en stock'),
    ),
    text({ fontSize: 16, color: SOFT, textAlign: 'center' }, item?.description ?? ''),
    text({ fontSize: 15, color: MUTED, textAlign: 'center' }, item ? `En vente dans /shop · ${formatNumber(item.price)} ${getBranding().currencySymbol}` : ''),
    box({ position: 'absolute', left: 0, right: 0, bottom: 0, height: 6, backgroundColor: formatHex(color) }),
  );
}

function rentalRow(rental: InventoryData['rentals'][number]): CardNode {
  return box(
    { alignItems: 'center', gap: 14 },
    rental.swatch
      ? box({
          width: 26,
          height: 26,
          borderRadius: 13,
          flexShrink: 0,
          border: '1.5px solid rgba(255,255,255,0.4)',
          ...(rental.swatch.startsWith('#') ? { backgroundColor: rental.swatch } : { backgroundImage: rental.swatch }),
        })
      : text({ width: 26, fontSize: 22 }, rental.emoji),
    box(
      { flexDirection: 'column', flexGrow: 1, minWidth: 0 },
      text({ fontSize: 19, fontWeight: 700, color: 'white', ...SHRINK_TO_FIT }, rental.label),
      rental.variant !== null && text({ fontSize: 15, color: MUTED, ...SHRINK_TO_FIT }, rental.variant),
    ),
    box(
      { flexDirection: 'column', alignItems: 'flex-end', flexShrink: 0 },
      text({ fontSize: 17, fontWeight: 700, color: SOFT }, `jusqu'au ${rental.expiresAt}`),
      text({ fontSize: 15, color: MUTED }, rental.daysLeft > 1 ? `encore ${plural(rental.daysLeft, 'jour')}` : 'dernier jour'),
    ),
  );
}

export const inventoryLook2026 = defineTabLook<InventoryData>({
  layout: LAYOUT,

  build(data, theme) {
    const { style } = theme;
    const shown = data.rentals.slice(0, MAX_RENTALS);
    const hidden = data.rentals.length - shown.length;

    return card(
      theme,
      LAYOUT,
      ...data.tiers.map((row, i) => packPanel(row, i, style)),

      titledPanel(
        PANELS.expeditions,
        style,
        '🗺️ Expéditions',
        box(
          { flexDirection: 'column', gap: 18 },
          ...data.tiers.map(row =>
            box(
              { alignItems: 'center', gap: 14 },
              tierIcon(row.icon, 30),
              text({ fontSize: 20, color: SOFT, flexGrow: 1 }, EXPEDITION_TIER_CONFIG[row.tier].label),
              text({ fontSize: 26, fontWeight: 800, color: row.tickets > 0 ? 'white' : MUTED }, formatNumber(row.tickets)),
            ),
          ),
        ),
        box(
          { flexDirection: 'column', gap: 8, marginTop: 'auto' },
          box(
            { justifyContent: 'space-between', fontSize: 17 },
            text({ color: MUTED }, '🧩 Fragments avant la prochaine'),
            text({ color: SOFT, fontWeight: 700 }, `${data.fragments} / ${FRAGMENTS_PER_EXPEDITION}`),
          ),
          meter(data.fragments / FRAGMENTS_PER_EXPEDITION, style.accent, 10),
          text({ fontSize: 15, color: MUTED }, 'Les expéditions se lancent depuis /peak-hunters.'),
        ),
      ),

      titledPanel(
        PANELS.rentals,
        style,
        '🛍️ Achats en cours',
        shown.length === 0
          ? text({ fontSize: 19, color: MUTED }, 'Rien en location pour l’instant : rôle coloré et designs de carte sont dans /shop.')
          : box({ flexDirection: 'column', gap: 20 }, ...shown.map(rentalRow)),
        hidden > 0 && text({ marginTop: 'auto', fontSize: 15, color: MUTED }, `+ ${plural(hidden, 'autre achat')}`),
      ),
    );
  },
});
