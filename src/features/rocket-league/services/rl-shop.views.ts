import { APIEmbed, AttachmentBuilder, EmbedBuilder } from 'discord.js';
import { ShopLine, ShopPost } from '../rocket-league.types';
import { CREDITS_CURRENCY_ID } from '../rocket-league.constants';
import { topLine } from './shop.rules';

const HEADER_COLOR = 0xf2c94c;
const MAX_FIELDS = 25;
const MAX_EMBEDS = 10;
const MAX_CHARS = 5800;

const RARITIES: Record<string, { label: string; color: number; emoji: string }> = {
  Common: { label: 'Commun', color: 0xb9bbbe, emoji: '⚪' },
  Uncommon: { label: 'Peu commun', color: 0x9fb4c7, emoji: '⚪' },
  Rare: { label: 'Rare', color: 0x7495ff, emoji: '🔵' },
  VeryRare: { label: 'Très rare', color: 0xa98dfd, emoji: '🟣' },
  Import: { label: 'Import', color: 0xe44b4b, emoji: '🔴' },
  Exotic: { label: 'Exotique', color: 0xf0ca2a, emoji: '🟡' },
  BlackMarket: { label: 'Marché noir', color: 0xe346c9, emoji: '💎' },
  Limited: { label: 'Limité', color: 0xf08a3e, emoji: '🟠' },
  Premium: { label: 'Premium', color: 0x6cd36c, emoji: '🟢' },
  Legacy: { label: 'Héritage', color: 0xc9a8ff, emoji: '🟤' },
};

const SLOTS: Record<string, string> = {
  Body: 'Carrosserie',
  Decal: 'Sticker',
  Wheels: 'Roues',
  'Rocket Boost': 'Boost',
  'Goal Explosion': 'Explosion de but',
  Trail: 'Traînée',
  Topper: 'Chapeau',
  Antenna: 'Antenne',
  'Player Banner': 'Bannière',
  'Avatar Border': 'Bordure d\'avatar',
  'Engine Audio': 'Son moteur',
  'Paint Finish': 'Finition',
  'Player Anthem': 'Hymne',
  'Player Title': 'Titre',
};

const SECTION_TITLES: Record<string, string> = { Featured: '⭐ Featured', Daily: '🗓️ Daily' };

export const rarityLabel = (rarity: string | null) => (rarity ? RARITIES[rarity]?.label ?? rarity : null);
export const slotLabel = (slot: string | null) => (slot ? SLOTS[slot] ?? slot : null);

export function formatShopDay(day: string): string {
  const label = new Date(`${day}T12:00:00Z`).toLocaleDateString('fr-FR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function priceLabel(line: ShopLine): string {
  if (line.price === null) return 'Prix inconnu';
  const currency = line.currencyId === CREDITS_CURRENCY_ID ? 'crédits' : `(devise ${line.currencyId})`;
  return `💰 **${line.price.toLocaleString('fr-FR')}** ${currency}`;
}

export function shopField(line: ShopLine): { name: string; value: string; inline: boolean } {
  const emoji = (line.rarity && RARITIES[line.rarity]?.emoji) || '▫️';
  const details = [slotLabel(line.slot), rarityLabel(line.rarity), line.paint ? `🎨 ${line.paint}` : null,
    line.extraItems ? `+${line.extraItems} objet(s)` : null].filter(Boolean).join(' · ');
  return {
    name: `${emoji} ${line.name}`.slice(0, 256),
    value: [details, priceLabel(line)].filter(Boolean).join('\n'),
    inline: true,
  };
}

const embedChars = (embed: APIEmbed) =>
  (embed.title?.length ?? 0) + (embed.description?.length ?? 0) + (embed.footer?.text.length ?? 0)
  + (embed.fields ?? []).reduce((sum, field) => sum + field.name.length + field.value.length, 0);

type ShopField = ReturnType<typeof shopField>;

function fieldPages(fields: ShopField[], maxChars: number): ShopField[][] {
  const pages: ShopField[][] = [];
  let chars = Infinity;
  for (const field of fields) {
    const size = field.name.length + field.value.length;
    if (pages.length === 0 || pages[pages.length - 1].length >= MAX_FIELDS || chars + size > maxChars) {
      pages.push([]);
      chars = 0;
    }
    pages[pages.length - 1].push(field);
    chars += size;
  }
  return pages;
}

export interface ShopMessage {
  embeds: EmbedBuilder[];
  files: AttachmentBuilder[];
}

export function shopMessages(post: ShopPost): ShopMessage[] {
  const header = new EmbedBuilder()
    .setColor(HEADER_COLOR)
    .setTitle('🛒 Boutique Rocket League')
    .setDescription([`**${formatShopDay(post.day)}**`, post.endsAt ? `Prochaine rotation <t:${post.endsAt}:R>, à <t:${post.endsAt}:t>` : null]
      .filter(Boolean).join('\n'));

  const cards: { embed: EmbedBuilder; file: AttachmentBuilder | null }[] = [];
  post.sections.forEach((section, index) => {
    const top = topLine(section.lines);
    const color = (top?.rarity && RARITIES[top.rarity]?.color) || HEADER_COLOR;
    const image = post.thumbnails[index];
    const file = image ? new AttachmentBuilder(image, { name: `rl-shop-${index}.jpg` }) : null;
    const title = SECTION_TITLES[section.title] ?? `🏷️ ${section.title}`;
    fieldPages(section.lines.map(shopField), MAX_CHARS - title.length).forEach((fields, page) => {
      const embed = new EmbedBuilder()
        .setColor(color)
        .setTitle(title)
        .addFields(fields);
      if (file && page === 0) embed.setThumbnail(`attachment://${file.name}`);
      cards.push({ embed, file: page === 0 ? file : null });
    });
  });

  const last = cards.at(-1)?.embed ?? header;
  if (post.endsAt) last.setFooter({ text: 'Prochaine rotation' }).setTimestamp(post.endsAt * 1000);

  const messages: ShopMessage[] = [{ embeds: [header], files: [] }];
  for (const card of cards) {
    let current = messages[messages.length - 1];
    const chars = current.embeds.reduce((sum, embed) => sum + embedChars(embed.data), 0);
    if (current.embeds.length >= MAX_EMBEDS || chars + embedChars(card.embed.data) > MAX_CHARS) {
      current = { embeds: [], files: [] };
      messages.push(current);
    }
    current.embeds.push(card.embed);
    if (card.file) current.files.push(card.file);
  }
  return messages;
}
