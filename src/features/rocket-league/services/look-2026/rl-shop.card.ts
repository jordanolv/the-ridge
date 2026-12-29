import { ShopLine } from '../../rocket-league.types';
import { getBranding } from '../../../../shared/config/branding';
import {
  CardNode, MUTED, ONE_LINE, RIDGE_ACCENT, RIDGE_ART, SOFT, TEXT, box, chip, coin, image, panel, rgba, sceneNode, text,
} from './rl-card.kit';
import { displayName, durationLabel, formatParisDateTime, formatShopDay, kindLabel, priceText, rarityColor, rarityLabel, unknownNameNote } from '../shop.labels';

export const SHOP_IMAGE_WIDTH = 1500;
const MARGIN = 28;
const GUTTER = 22;
const COLUMNS = 4;
const HEADER_HEIGHT = 170;
const FOOTER_HEIGHT = 76;
const CARD_WIDTH = (SHOP_IMAGE_WIDTH - 2 * MARGIN - (COLUMNS - 1) * GUTTER) / COLUMNS;
const ART_HEIGHT = 250;
const CARD_HEIGHT = 430;

export interface ShopPage {
  title: string;
  day: string;
  endsAt: number | null;
  nowS: number;
  lines: ShopLine[];
  images: (Buffer | null)[];
  page: number;
  pages: number;
  logo: Buffer | null;
  background: string | null;
}

export function shopPageHeight(count: number): number {
  const rows = Math.max(1, Math.ceil(count / COLUMNS));
  return MARGIN + HEADER_HEIGHT + GUTTER + rows * CARD_HEIGHT + (rows - 1) * GUTTER + GUTTER + FOOTER_HEIGHT + MARGIN;
}

function placeholder(line: ShopLine): CardNode {
  return box(
    { width: '100%', height: '100%', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' },
    box(
      {
        width: 92, height: 92, borderRadius: 46, alignItems: 'center', justifyContent: 'center',
        border: `3px dashed ${rgba(rarityColor(line.rarity), 0.7)}`,
      },
      text({ fontSize: 44, fontWeight: 900, color: rgba(rarityColor(line.rarity), 0.9) }, '?'),
    ),
    text({ fontSize: 15, color: MUTED, marginTop: 12 }, 'Aperçu indisponible'),
  );
}

function art(line: ShopLine, picture: Buffer | null, nowS: number): CardNode {
  const duration = durationLabel(line.endDate, nowS);
  const thumbnail = picture && !line.imageUrl;
  return box(
    {
      position: 'relative', width: CARD_WIDTH, height: ART_HEIGHT, alignItems: 'center', justifyContent: 'center',
      ...(thumbnail ? { backgroundColor: '#000000' } : {
        backgroundColor: RIDGE_ART,
        backgroundImage: `radial-gradient(circle at 50% 60%, ${rgba(rarityColor(line.rarity), 0.35)} 0%, rgba(30, 40, 55, 0) 70%)`,
      }),
    },
    picture
      ? image(picture, thumbnail
        ? { width: ART_HEIGHT, height: ART_HEIGHT, objectFit: 'contain' }
        : { width: CARD_WIDTH, height: ART_HEIGHT, objectFit: 'cover' })
      : placeholder(line),
    box(
      { position: 'absolute', top: 12, left: 12, right: 12, justifyContent: 'space-between' },
      duration ? chip(duration, 'rgba(30, 40, 55, 0.85)', TEXT) : box({}),
      line.featured ? chip('À LA UNE', RIDGE_ACCENT, '#13202b') : null,
    ),
  );
}

function paintRow(line: ShopLine): CardNode | null {
  if (!line.paint) return null;
  return box(
    { alignItems: 'center', marginTop: 8 },
    box({
      width: 16, height: 16, borderRadius: 8, marginRight: 8, border: '2px solid rgba(255,255,255,0.6)',
      backgroundColor: line.paintHex && /^#[0-9a-f]{6}$/i.test(line.paintHex) ? line.paintHex : '#777777',
    }),
    text({ fontSize: 15, color: MUTED, ...ONE_LINE }, line.paint),
  );
}

function card(line: ShopLine, picture: Buffer | null, nowS: number): CardNode {
  const color = rarityColor(line.rarity);
  const details = [kindLabel(line), rarityLabel(line.rarity)].filter(Boolean).join(' · ');
  const note = unknownNameNote(line);
  return box(
    {
      ...panel, width: CARD_WIDTH, height: CARD_HEIGHT, flexDirection: 'column', overflow: 'hidden',
      ...(line.featured ? { border: `3px solid ${RIDGE_ACCENT}`, boxShadow: `0 0 26px ${rgba(RIDGE_ACCENT, 0.75)}` } : {}),
    },
    art(line, picture, nowS),
    box({ height: 5, backgroundColor: color }),
    box(
      { flexDirection: 'column', flexGrow: 1, padding: '14px 16px 16px' },
      text({ fontSize: 23, fontWeight: 700, color: TEXT, ...ONE_LINE }, displayName(line)),
      details ? box(
        { alignItems: 'center', marginTop: 6 },
        box({ width: 10, height: 10, borderRadius: 5, marginRight: 8, flexShrink: 0, backgroundColor: color }),
        text({ fontSize: 15, fontWeight: 700, color: SOFT, ...ONE_LINE }, details),
      ) : null,
      note ? text({ fontSize: 13, color: MUTED, marginTop: 6, ...ONE_LINE }, note) : paintRow(line),
      box({ flexGrow: 1 }),
      box(
        { alignItems: 'center', justifyContent: 'space-between' },
        box(
          { alignItems: 'center' },
          line.price ? coin(24) : null,
          text({ fontSize: 24, fontWeight: 900, color: TEXT, marginLeft: line.price ? 8 : 0 }, priceText(line)),
        ),
        line.extraItems ? text({ fontSize: 14, color: MUTED }, `+${line.extraItems} objet${line.extraItems > 1 ? 's' : ''}`) : null,
      ),
    ),
  );
}

function header(page: ShopPage): CardNode {
  return box(
    { ...panel, height: HEADER_HEIGHT, alignItems: 'center', justifyContent: 'space-between', padding: '0 32px' },
    box(
      { alignItems: 'center', minWidth: 0, flexGrow: 1 },
      page.logo ? image(page.logo, { width: 104, height: 104, marginRight: 28, objectFit: 'contain' }) : null,
      box(
        { flexDirection: 'column', minWidth: 0, flexGrow: 1 },
        text({ fontSize: 18, fontWeight: 700, color: RIDGE_ACCENT, letterSpacing: 4 }, 'BOUTIQUE ROCKET LEAGUE'),
        text({ fontSize: 54, fontWeight: 900, color: TEXT, marginTop: 2, ...ONE_LINE, maxWidth: 1000 }, page.title.toUpperCase()),
        text({ fontSize: 22, color: SOFT, marginTop: 2 }, formatShopDay(page.day)),
      ),
    ),
    page.pages > 1 ? chip(`${page.page} / ${page.pages}`, 'rgba(255, 255, 255, 0.16)', TEXT) : null,
  );
}

function footer(page: ShopPage): CardNode {
  return box(
    { ...panel, height: FOOTER_HEIGHT, alignItems: 'center', justifyContent: 'space-between', padding: '0 32px' },
    text({ fontSize: 20, color: SOFT }, page.endsAt ? `Prochaine rotation : ${formatParisDateTime(page.endsAt)} (Paris)` : 'Boutique en cours'),
    text({ fontSize: 20, fontWeight: 900, color: TEXT, letterSpacing: 3 }, getBranding().brandName.toUpperCase()),
  );
}

export function shopPageNode(page: ShopPage): CardNode {
  const width = SHOP_IMAGE_WIDTH;
  const height = shopPageHeight(page.lines.length);
  const rows: CardNode[] = [];
  for (let i = 0; i < page.lines.length; i += COLUMNS) {
    rows.push(box(
      { gap: GUTTER },
      ...page.lines.slice(i, i + COLUMNS).map((line, offset) => card(line, page.images[i + offset] ?? null, page.nowS)),
    ));
  }
  return sceneNode(width, height, page.background, box(
    { position: 'absolute', left: 0, top: 0, width, height, flexDirection: 'column', padding: MARGIN, gap: GUTTER },
    header(page),
    box({ flexDirection: 'column', gap: GUTTER }, ...rows),
    footer(page),
  ));
}
