import { ShopLine } from '../rocket-league.types';
import { CREAM, INK, SKY } from '../../../shared/visual-identity/palette';
import {
  CardNode, HEADER_HEIGHT, MUTED, ONE_LINE, SOFT, STAGE, TEXT, box, chip, coin, display, footer, header, image, panel, rgba, sceneNode, tag, text,
} from './rl-card.kit';
import { displayName, durationLabel, formatParisDateTime, formatShopDay, kindLabel, priceText, rarityColor, rarityLabel, unknownNameNote } from './shop.labels';

export const SHOP_IMAGE_WIDTH = 1500;
const MARGIN = 28;
const GUTTER = 22;
const COLUMNS = 4;
const FOOTER_HEIGHT = 76;
const TOP = 14;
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
}

export function shopPageHeight(count: number): number {
  const rows = Math.max(1, Math.ceil(count / COLUMNS));
  return TOP + HEADER_HEIGHT + GUTTER + rows * CARD_HEIGHT + (rows - 1) * GUTTER + GUTTER + FOOTER_HEIGHT + MARGIN;
}

function placeholder(line: ShopLine): CardNode {
  return box(
    { width: '100%', height: '100%', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' },
    box(
      {
        width: 92, height: 92, borderRadius: 46, alignItems: 'center', justifyContent: 'center',
        border: `3px dashed ${rgba(rarityColor(line.rarity), 0.8)}`,
      },
      text({ ...display(48), color: rgba(rarityColor(line.rarity), 0.95) }, '?'),
    ),
    text({ fontSize: 15, color: rgba(CREAM, 0.6), marginTop: 12 }, 'Aperçu indisponible'),
  );
}

function art(line: ShopLine, picture: Buffer | null, nowS: number): CardNode {
  const duration = durationLabel(line.endDate, nowS);
  const thumbnail = picture && !line.imageUrl;
  return box(
    {
      position: 'relative', width: CARD_WIDTH, height: ART_HEIGHT, alignItems: 'center', justifyContent: 'center',
      ...(thumbnail ? { backgroundColor: '#000000' } : {
        backgroundColor: STAGE,
        backgroundImage: `radial-gradient(circle at 50% 60%, ${rgba(rarityColor(line.rarity), 0.4)} 0%, ${rgba(STAGE, 0)} 70%)`,
      }),
    },
    picture
      ? image(picture, thumbnail
        ? { width: ART_HEIGHT, height: ART_HEIGHT, objectFit: 'contain' }
        : { width: CARD_WIDTH, height: ART_HEIGHT, objectFit: 'cover' })
      : placeholder(line),
    box(
      { position: 'absolute', top: 12, left: 12, right: 12, justifyContent: 'space-between' },
      duration ? chip(duration, CREAM, INK) : box({}),
      line.featured ? tag('À la une', { size: 18, tilt: 3 }) : null,
    ),
  );
}

function paintRow(line: ShopLine): CardNode | null {
  if (!line.paint) return null;
  return box(
    { alignItems: 'center', marginTop: 8 },
    box({
      width: 16, height: 16, borderRadius: 8, marginRight: 8, flexShrink: 0, border: `2px solid ${INK}`,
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
      ...(line.featured ? { boxShadow: `7px 7px 0 ${SKY}`, border: `3px solid ${INK}` } : {}),
    },
    art(line, picture, nowS),
    box({ height: 8, backgroundColor: color, borderTop: `2px solid ${INK}`, borderBottom: `2px solid ${INK}`, flexShrink: 0 }),
    box(
      { flexDirection: 'column', flexGrow: 1, padding: '14px 16px 16px' },
      text({ ...display(28), color: TEXT, ...ONE_LINE }, displayName(line)),
      details ? box(
        { alignItems: 'center', marginTop: 6 },
        box({ width: 11, height: 11, borderRadius: 6, marginRight: 8, flexShrink: 0, backgroundColor: color, border: `1.5px solid ${INK}` }),
        text({ fontSize: 15, fontWeight: 700, color: SOFT, ...ONE_LINE }, details),
      ) : null,
      note ? text({ fontSize: 13, color: MUTED, marginTop: 6, ...ONE_LINE }, note) : paintRow(line),
      box({ flexGrow: 1 }),
      box(
        { alignItems: 'center', justifyContent: 'space-between' },
        box(
          { alignItems: 'center' },
          line.price ? coin(24) : null,
          text({ ...display(28), color: TEXT, marginLeft: line.price ? 8 : 0, ...ONE_LINE, maxWidth: CARD_WIDTH - 110 }, priceText(line)),
        ),
        line.extraItems ? text({ fontSize: 14, color: MUTED }, `+${line.extraItems} objet${line.extraItems > 1 ? 's' : ''}`) : null,
      ),
    ),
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
  const subtitle = [formatShopDay(page.day), page.pages > 1 ? `page ${page.page} / ${page.pages}` : null].filter(Boolean).join(' · ');
  return sceneNode(width, height, box(
    { position: 'absolute', left: 0, top: 0, width, height, flexDirection: 'column', padding: `${TOP}px ${MARGIN}px ${MARGIN}px`, gap: GUTTER },
    header('Boutique Rocket League', page.title.toLocaleUpperCase('fr-FR'), subtitle, null, width - 2 * MARGIN),
    box({ flexDirection: 'column', gap: GUTTER }, ...rows),
    footer(text({ fontSize: 19, opacity: 0.8 }, page.endsAt ? `Prochaine rotation : ${formatParisDateTime(page.endsAt)} (Paris)` : 'Boutique en cours')),
  ));
}
