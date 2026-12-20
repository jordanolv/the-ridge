import { APIEmbed, APIEmbedField, ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from 'discord.js';
import { activityLaunchButtonId } from '../../../shared/activity/launch-button';
import { ShopLine, ShopSection, ShopView } from '../rocket-league.types';
import { CREDITS_CURRENCY_ID, RL_SHOP_BUTTON_PREFIX, SHOP_MAX_SECTIONS } from '../rocket-league.constants';
import { DEFAULT_COLOR } from '../../../shared/constants';
import { getBranding } from '../../../shared/config/branding';
import { DAILY_SECTION_TITLE } from './shop.rules';
import { displayName, kindLabel, priceText, rarityEmoji, rarityLabel } from './shop.labels';

const SHOP_COLOR = Number.parseInt(DEFAULT_COLOR.slice(1), 16);
const LOGO_FILE = 'the-ridge.png';
const footerText = () => `${getBranding().brandName} · Boutique Rocket League`;
const MAX_FIELDS = 25;
const MAX_EMBEDS = 10;
const MAX_CHARS = 5800;
const BUTTONS_PER_ROW = 5;
const MAX_LABEL = 80;

export function shopButtonId(snapshotId: string, sectionIndex: number): string {
  return `${RL_SHOP_BUTTON_PREFIX}:${snapshotId}:${sectionIndex}`;
}

export function parseShopButtonId(customId: string): { snapshotId: string; sectionIndex: number } | null {
  const match = new RegExp(`^${RL_SHOP_BUTTON_PREFIX}:([a-f0-9]{24}):(\\d{1,2})$`).exec(customId);
  return match ? { snapshotId: match[1], sectionIndex: Number(match[2]) } : null;
}

export function shopButtons(
  view: Pick<ShopView, 'snapshot' | 'sectionIndex'>,
  options: { includeActivityButton?: boolean } = {},
): ActionRowBuilder<ButtonBuilder>[] {
  const { snapshot, sectionIndex } = view;
  const sectionButtons = snapshot.sections.length >= 2
    ? snapshot.sections.slice(0, SHOP_MAX_SECTIONS).map((section, index) => new ButtonBuilder()
      .setCustomId(shopButtonId(snapshot.id, index))
      .setLabel(section.title.slice(0, MAX_LABEL))
      .setStyle(index === sectionIndex ? ButtonStyle.Primary : ButtonStyle.Secondary)
      .setDisabled(index === sectionIndex))
    : [];
  const buttons = [...sectionButtons];
  if (options.includeActivityButton && buttons.length < SHOP_MAX_SECTIONS) {
    buttons.push(new ButtonBuilder()
      .setCustomId(activityLaunchButtonId('rocket-league', { section: 'shop' }))
      .setLabel("Ouvrir dans l'Activity")
      .setEmoji('🚀')
      .setStyle(ButtonStyle.Secondary));
  }
  const rows: ActionRowBuilder<ButtonBuilder>[] = [];
  for (let i = 0; i < buttons.length; i += BUTTONS_PER_ROW) {
    rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(buttons.slice(i, i + BUTTONS_PER_ROW)));
  }
  return rows;
}

export function priceRange(lines: ShopLine[]): string | null {
  const prices = lines.filter((line) => line.price !== null && line.currencyId === CREDITS_CURRENCY_ID).map((line) => line.price!);
  if (prices.length === 0) return null;
  const [min, max] = [Math.min(...prices), Math.max(...prices)].map((price) => price.toLocaleString('fr-FR'));
  return min === max ? `${min} crédits` : `${min} - ${max} crédits`;
}

function earliestEnd(lines: ShopLine[]): number | null {
  const ends = lines.map((line) => line.endDate ?? 0).filter((end) => end > 0);
  return ends.length ? Math.min(...ends) : null;
}

export interface ExpirationGroup {
  label: string;
  endsAt: number;
}

export function expirationGroups(section: ShopSection): ExpirationGroup[] {
  const othersLabel = section.title === DAILY_SECTION_TITLE ? 'Expiration des objets du jour' : 'Expiration de la vitrine';
  const groups = [
    { label: 'Expiration des objets à la une', end: earliestEnd(section.lines.filter((line) => line.featured)) },
    { label: othersLabel, end: earliestEnd(section.lines.filter((line) => !line.featured)) },
  ];
  return groups.filter((group): group is { label: string; end: number } => group.end !== null)
    .map((group) => ({ label: group.label, endsAt: group.end }));
}

export function expirationFields(section: ShopSection): APIEmbedField[] {
  return expirationGroups(section).map((group) => ({ name: group.label, value: `<t:${group.endsAt}:f>`, inline: true }));
}

function priceLabel(line: ShopLine): string {
  const price = priceText(line);
  return line.price && line.currencyId === CREDITS_CURRENCY_ID ? `💰 **${price}** crédits` : `💰 ${price}`;
}

export function shopField(line: ShopLine): APIEmbedField {
  const details = [kindLabel(line), rarityLabel(line.rarity), line.paint ? `🎨 ${line.paint}` : null,
    line.extraItems ? `+${line.extraItems} objet(s)` : null].filter(Boolean).join(' · ');
  return {
    name: `${line.featured ? '⭐' : rarityEmoji(line.rarity)} ${displayName(line)}`.slice(0, 256),
    value: [details, priceLabel(line)].filter(Boolean).join('\n'),
    inline: true,
  };
}

const embedChars = (embed: APIEmbed) =>
  (embed.title?.length ?? 0) + (embed.description?.length ?? 0) + (embed.footer?.text.length ?? 0)
  + (embed.fields ?? []).reduce((sum, field) => sum + field.name.length + field.value.length, 0);

const imageName = (sectionIndex: number, page: number) => `boutique-rl-${sectionIndex + 1}-${page + 1}.png`;

function headerEmbed(view: ShopView, section: ShopSection, withLogo: boolean): EmbedBuilder {
  const range = priceRange(section.lines);
  const embed = new EmbedBuilder()
    .setColor(SHOP_COLOR)
    .setTitle(`${section.title} (${view.snapshot.day})`.slice(0, 256))
    .addFields([...(range ? [{ name: 'Fourchette de prix', value: range, inline: true }] : []), ...expirationFields(section)]);
  if (withLogo) embed.setThumbnail(`attachment://${LOGO_FILE}`);
  return embed;
}

function imageEmbeds(header: EmbedBuilder, images: Buffer[], sectionIndex: number): EmbedBuilder[] {
  return images.map((_, page) => (page === 0 ? header : new EmbedBuilder().setColor(SHOP_COLOR))
    .setImage(`attachment://${imageName(sectionIndex, page)}`));
}

function textEmbeds(header: EmbedBuilder, section: ShopSection): { embeds: EmbedBuilder[]; hidden: number } {
  const embeds = [header];
  let chars = embedChars(header.data) + footerText().length;
  let shown = 0;

  for (const field of section.lines.map(shopField)) {
    const size = field.name.length + field.value.length;
    if (chars + size > MAX_CHARS) break;
    let current = embeds[embeds.length - 1];
    if (current === header || (current.data.fields?.length ?? 0) >= MAX_FIELDS) {
      if (embeds.length >= MAX_EMBEDS) break;
      current = new EmbedBuilder().setColor(SHOP_COLOR);
      embeds.push(current);
    }
    current.addFields(field);
    chars += size;
    shown++;
  }
  return { embeds, hidden: section.lines.length - shown };
}

export interface ShopMessage {
  embeds: EmbedBuilder[];
  files: AttachmentBuilder[];
  components: ActionRowBuilder<ButtonBuilder>[];
}

export function shopMessage(
  view: ShopView,
  logo: Buffer | null,
  options: { includeActivityButton?: boolean } = {},
): ShopMessage {
  const section = view.snapshot.sections[view.sectionIndex];
  const header = headerEmbed(view, section, logo !== null);
  const { embeds, hidden } = view.images
    ? { embeds: imageEmbeds(header, view.images, view.sectionIndex), hidden: 0 }
    : textEmbeds(header, section);

  const footer = [hidden > 0 ? `… et ${hidden} autre(s) objet(s)` : null, footerText()].filter(Boolean).join(' · ');
  embeds[embeds.length - 1].setFooter({ text: footer }).setTimestamp(view.snapshot.takenAt * 1000);

  const pages = (view.images ?? []).map((image, page) => new AttachmentBuilder(image, { name: imageName(view.sectionIndex, page) })
    .setDescription(`${section.title} — ${section.lines.length} objet(s)`.slice(0, 1024)));
  return {
    embeds,
    files: [...pages, ...(logo ? [new AttachmentBuilder(logo, { name: LOGO_FILE })] : [])],
    components: shopButtons(view, options),
  };
}
