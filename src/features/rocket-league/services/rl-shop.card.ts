import { ShopLine } from '../rocket-league.types';
import { displayName, durationLabel, formatParisDateTime, formatShopDay, kindLabel, priceText, rarityColor, rarityLabel, unknownNameNote } from './shop.labels';

type Style = Record<string, string | number>;

export type ShopNode =
  | { type: 'container'; style: Style; children: ShopNode[] }
  | { type: 'text'; text: string; style: Style }
  | { type: 'image'; src: Buffer | string; style: Style };

const box = (style: Style, ...children: (ShopNode | null | false)[]): ShopNode => ({
  type: 'container',
  style: { display: 'flex', ...style },
  children: children.filter((child): child is ShopNode => Boolean(child)),
});
const text = (style: Style, content: string): ShopNode => ({ type: 'text', text: content, style });
const image = (src: Buffer | string, style: Style): ShopNode => ({ type: 'image', src, style });

export const FONT_FAMILY = 'Roboto';
export const SHOP_IMAGE_WIDTH = 1500;
const MARGIN = 28;
const GUTTER = 22;
const COLUMNS = 4;
const RADIUS = 12;
const HEADER_HEIGHT = 170;
const FOOTER_HEIGHT = 76;
const CARD_WIDTH = (SHOP_IMAGE_WIDTH - 2 * MARGIN - (COLUMNS - 1) * GUTTER) / COLUMNS;
const ART_HEIGHT = 250;
const CARD_HEIGHT = 430;

const RIDGE_SKY = 'linear-gradient(135deg, #a9d8f5 0%, #d4e7f5 50%, #9fc9ec 100%)';
const RIDGE_PANEL = 'rgba(52, 59, 71, 0.6)';
const RIDGE_ART = 'rgba(30, 40, 55, 0.45)';
const RIDGE_BORDER = '1.5px solid rgba(255, 255, 255, 0.18)';
const RIDGE_BLUR = 'blur(14px)';
const RIDGE_ACCENT = '#55CCFC';
const TEXT = '#ffffff';
const SOFT = 'rgba(255, 255, 255, 0.85)';
const MUTED = 'rgba(255, 255, 255, 0.55)';
const ONE_LINE: Style = { whiteSpace: 'nowrap', textFit: 'shrink' };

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

function rgba(hex: string, alpha: number): string {
  const value = parseInt(hex.replace('#', ''), 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
}

const panel: Style = { borderRadius: RADIUS, backgroundColor: RIDGE_PANEL, border: RIDGE_BORDER, backdropFilter: RIDGE_BLUR };

function coin(size: number): ShopNode {
  return box(
    {
      width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center',
      backgroundImage: 'linear-gradient(135deg, #ffe08a 0%, #f2b233 100%)', border: '2px solid #b77d12',
    },
    box({ width: size * 0.45, height: size * 0.45, borderRadius: size, border: '2px solid rgba(120, 70, 0, 0.55)' }),
  );
}

function badge(label: string, background: string, color: string): ShopNode {
  return box(
    { padding: '5px 10px', borderRadius: 8, backgroundColor: background },
    text({ fontSize: 14, fontWeight: 900, color, letterSpacing: 1 }, label),
  );
}

function placeholder(line: ShopLine): ShopNode {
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

function art(line: ShopLine, picture: Buffer | null, nowS: number): ShopNode {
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
      duration ? badge(duration, 'rgba(30, 40, 55, 0.85)', TEXT) : box({}),
      line.featured ? badge('À LA UNE', RIDGE_ACCENT, '#13202b') : null,
    ),
  );
}

function paintRow(line: ShopLine): ShopNode | null {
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

function card(line: ShopLine, picture: Buffer | null, nowS: number): ShopNode {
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

function header(page: ShopPage): ShopNode {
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
    page.pages > 1 ? badge(`${page.page} / ${page.pages}`, 'rgba(255, 255, 255, 0.16)', TEXT) : null,
  );
}

function footer(page: ShopPage): ShopNode {
  return box(
    { ...panel, height: FOOTER_HEIGHT, alignItems: 'center', justifyContent: 'space-between', padding: '0 32px' },
    text({ fontSize: 20, color: SOFT }, page.endsAt ? `Prochaine rotation : ${formatParisDateTime(page.endsAt)} (Paris)` : 'Boutique en cours'),
    text({ fontSize: 20, fontWeight: 900, color: TEXT, letterSpacing: 3 }, 'THE RIDGE'),
  );
}

export function shopPageNode(page: ShopPage): ShopNode {
  const width = SHOP_IMAGE_WIDTH;
  const height = shopPageHeight(page.lines.length);
  const rows: ShopNode[] = [];
  for (let i = 0; i < page.lines.length; i += COLUMNS) {
    rows.push(box(
      { gap: GUTTER },
      ...page.lines.slice(i, i + COLUMNS).map((line, offset) => card(line, page.images[i + offset] ?? null, page.nowS)),
    ));
  }
  return box(
    { position: 'relative', width, height, fontFamily: FONT_FAMILY, backgroundImage: RIDGE_SKY },
    page.background ? image(page.background, { position: 'absolute', left: 0, top: 0, width, height, objectFit: 'cover' }) : null,
    box(
      { position: 'absolute', left: 0, top: 0, width, height, flexDirection: 'column', padding: MARGIN, gap: GUTTER },
      header(page),
      box({ flexDirection: 'column', gap: GUTTER }, ...rows),
      footer(page),
    ),
  );
}
