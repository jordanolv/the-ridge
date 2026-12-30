import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder } from 'discord.js';
import { activityLaunchButtonId } from '../../../shared/activity/launch-button';
import { isOutOfSet, TCG_RARITY_COLORS, TCG_RARITY_LABELS, TCG_RARITY_SYMBOLS, tcgRarityRank, type TcgRarity } from '../tcg.types';

export const TCG_VIEW_ID = 'tcg';
export const TCG_GALLERY_MAX_ITEMS = 5;

export interface TcgPublishedCard {
  title: string;
  rarity: TcgRarity;
  number: number;
  setCode: string;
  printedTotal: number;
  isNew: boolean;
  imageFile: string | null;
}

export interface TcgPublication {
  userId: string;
  boosterName: string;
  boosterIcon: string;
  cards: TcgPublishedCard[];
}

const pad = (value: number) => String(value).padStart(3, '0');

export function tcgCardNumber(card: Pick<TcgPublishedCard, 'number' | 'setCode' | 'printedTotal' | 'rarity'>): string {
  const total = card.printedTotal > 0 ? `/${pad(card.printedTotal)}` : '';
  return `${card.setCode} ${pad(card.number)}${total}${isOutOfSet(card.rarity) ? ' ✦' : ''}`;
}

const cardLine = (card: TcgPublishedCard) =>
  `${TCG_RARITY_SYMBOLS[card.rarity]} **${card.title}** · ${TCG_RARITY_LABELS[card.rarity]} · \`${tcgCardNumber(card)}\`${card.isNew ? ' 🆕' : ''}`;

export const highestTcgRarity = (rarities: readonly TcgRarity[]): TcgRarity =>
  rarities.reduce((best, rarity) => (tcgRarityRank(rarity) > tcgRarityRank(best) ? rarity : best), 'common' as TcgRarity);

const hexToInt = (hex: string) => Number.parseInt(hex.slice(1), 16);

export function tcgPublicationMessage(publication: TcgPublication): ContainerBuilder {
  const { cards } = publication;
  const best = highestTcgRarity(cards.map(card => card.rarity));
  const fresh = cards.filter(card => card.isNew).length;
  const icon = publication.boosterIcon || '🃏';
  const container = new ContainerBuilder()
    .setAccentColor(hexToInt(TCG_RARITY_COLORS[best]))
    .addTextDisplayComponents(text => text.setContent(`## ${icon} ${publication.boosterName}\n-# <@${publication.userId}> a ouvert un booster`));

  const images = cards.flatMap(card => (card.imageFile ? [card] : [])).slice(0, TCG_GALLERY_MAX_ITEMS);
  if (images.length > 0) {
    container.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        ...images.map(card => new MediaGalleryItemBuilder().setURL(`attachment://${card.imageFile}`).setDescription(card.title.slice(0, 1000))),
      ),
    );
  }

  return container
    .addTextDisplayComponents(text =>
      text.setContent(`${cards.map(cardLine).join('\n')}\n-# ✨ ${fresh} nouvelle${fresh > 1 ? 's' : ''} sur ${cards.length}`),
    )
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId(activityLaunchButtonId(TCG_VIEW_ID)).setLabel('Ouvrir mes boosters').setEmoji('🃏').setStyle(ButtonStyle.Primary),
      ),
    );
}
