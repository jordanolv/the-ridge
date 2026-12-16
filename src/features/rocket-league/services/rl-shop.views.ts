import { APIEmbed, ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from 'discord.js';
import { ShopLine, ShopSection, ShopSnapshot, ShopView } from '../rocket-league.types';
import { CREDITS_CURRENCY_ID, RL_SHOP_BUTTON_PREFIX, SHOP_MAX_SECTIONS } from '../rocket-league.constants';
import { topLine } from './shop.rules';
import { displayName, formatShopDay, kindLabel, priceText, rarityColor, rarityEmoji, rarityLabel } from './shop.labels';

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

export function shopButtons(snapshot: ShopSnapshot, selected: number): ActionRowBuilder<ButtonBuilder>[] {
  if (snapshot.sections.length < 2) return [];
  const buttons = snapshot.sections.slice(0, SHOP_MAX_SECTIONS).map((section, index) => new ButtonBuilder()
    .setCustomId(shopButtonId(snapshot.id, index))
    .setLabel(section.title.slice(0, MAX_LABEL))
    .setStyle(index === selected ? ButtonStyle.Primary : ButtonStyle.Secondary));
  const rows: ActionRowBuilder<ButtonBuilder>[] = [];
  for (let i = 0; i < buttons.length; i += BUTTONS_PER_ROW) {
    rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(buttons.slice(i, i + BUTTONS_PER_ROW)));
  }
  return rows;
}

function shopContent(view: ShopView): string {
  const { snapshot } = view;
  const title = snapshot.sections[view.sectionIndex].title;
  const rotation = !snapshot.endsAt ? null
    : snapshot.endsAt > view.nowS ? `prochaine rotation <t:${snapshot.endsAt}:R>`
      : `boutique terminée <t:${snapshot.endsAt}:R>`;
  return [`🛒 **Boutique Rocket League** · ${title}`, rotation].filter(Boolean).join(' — ');
}

function priceLabel(line: ShopLine): string {
  const price = priceText(line);
  return line.price && line.currencyId === CREDITS_CURRENCY_ID ? `💰 **${price}** crédits` : `💰 ${price}`;
}

export function shopField(line: ShopLine): { name: string; value: string; inline: boolean } {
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

function sectionEmbeds(snapshot: ShopSnapshot, section: ShopSection): EmbedBuilder[] {
  const color = Number.parseInt(rarityColor(topLine(section.lines)?.rarity ?? null).slice(1), 16);
  const header = new EmbedBuilder()
    .setColor(color)
    .setTitle(`🛒 ${section.title}`.slice(0, 256))
    .setDescription(`**${formatShopDay(snapshot.day)}**`);
  const embeds = [header];
  let chars = embedChars(header.data);
  let shown = 0;

  for (const field of section.lines.map(shopField)) {
    const size = field.name.length + field.value.length;
    if (chars + size > MAX_CHARS) break;
    let current = embeds[embeds.length - 1];
    if ((current.data.fields?.length ?? 0) >= MAX_FIELDS) {
      if (embeds.length >= MAX_EMBEDS) break;
      current = new EmbedBuilder().setColor(color);
      embeds.push(current);
    }
    current.addFields(field);
    chars += size;
    shown++;
  }

  const hidden = section.lines.length - shown;
  const last = embeds[embeds.length - 1];
  if (hidden > 0) last.setFooter({ text: `… et ${hidden} autre(s) objet(s)` });
  if (snapshot.endsAt) last.setFooter({ text: [last.data.footer?.text, 'Prochaine rotation'].filter(Boolean).join(' · ') }).setTimestamp(snapshot.endsAt * 1000);
  return embeds;
}

export interface ShopMessage {
  content: string;
  embeds: EmbedBuilder[];
  files: AttachmentBuilder[];
  components: ActionRowBuilder<ButtonBuilder>[];
}

export function shopMessage(view: ShopView): ShopMessage {
  const section = view.snapshot.sections[view.sectionIndex];
  const images = view.images ?? [];
  return {
    content: shopContent(view),
    embeds: view.images ? [] : sectionEmbeds(view.snapshot, section),
    files: images.map((image, index) => new AttachmentBuilder(image, { name: `boutique-rl-${view.sectionIndex + 1}-${index + 1}.png` })
      .setDescription(`${section.title} — ${section.lines.length} objet(s)`.slice(0, 1024))),
    components: shopButtons(view.snapshot, view.sectionIndex),
  };
}
