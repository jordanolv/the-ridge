import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder } from 'discord.js';
import { peakHuntersGateway, type PeakHuntersCardDraw } from '../../../shared/peak-hunters';
import { launchButtonId } from '../activity-views';
import { openedCards } from './opening-cards';
import type { PackOpeningRecord } from './pack-opening.store';

const OTHER_PACK_STRIP = /^pack-[\w-]+\.webp$/;
const PUBLICATION_TAG = /(?:^|\s)#([\w-]+)(?=$|\s)/g;

export const publicationFileName = (opening: Pick<PackOpeningRecord, 'openingId'>) => `pack-${opening.openingId}.webp`;
export const publicationTag = (opening: Pick<PackOpeningRecord, 'openingId'>) => `#${opening.openingId}`;

function hasPublicationTag(text: string, opening: Pick<PackOpeningRecord, 'openingId'>): boolean {
  for (const match of text.matchAll(PUBLICATION_TAG)) {
    if (match[1] === opening.openingId) return true;
  }
  return false;
}

function cardLine(card: PeakHuntersCardDraw): string {
  const { emoji, label } = peakHuntersGateway.rarityMeta(card.rarity);
  const flags = card.mountain.flags?.length ? ` ${card.mountain.flags.join(' ')}` : '';
  const status = card.isDuplicate ? `🔁 Doublon · +${card.fragmentsGained} 🧩` : '✨ Nouvelle';
  const bonus = card.expeditionsAwarded > 0 ? ` · 🗺️ +${card.expeditionsAwarded} expédition${card.expeditionsAwarded > 1 ? 's' : ''}` : '';
  return `${emoji} **${card.mountain.mountainLabel}**${flags} · ${label} · ${status}${bonus}`;
}

export function publicationSignature(opening: PackOpeningRecord): string {
  return openedCards(opening).map(cardLine).join('\n');
}

export interface PostedMessage {
  authorId: string;
  createdAt: number;
  attachmentNames: string[];
  text: string;
}

/** L'image ou, sans image, le repère textuel porte l'identifiant unique de l'ouverture. */
export function isPublicationOf(message: PostedMessage, opening: PackOpeningRecord, botId: string): boolean {
  if (message.authorId !== botId || message.createdAt < opening.createdAt.getTime()) return false;
  const expectedFile = publicationFileName(opening);
  if (message.attachmentNames.includes(expectedFile)) return true;
  if (message.attachmentNames.some(name => OTHER_PACK_STRIP.test(name))) return false;
  return (
    hasPublicationTag(message.text, opening) &&
    message.text.includes(`<@${opening.userId}>`) &&
    message.text.includes(publicationSignature(opening))
  );
}

function totalsLine(cards: PeakHuntersCardDraw[], tag?: string): string {
  const fresh = cards.filter(card => !card.isDuplicate).length;
  const fragments = cards.reduce((sum, card) => sum + card.fragmentsGained, 0);
  const expeditions = cards.reduce((sum, card) => sum + card.expeditionsAwarded, 0);
  const parts = [`✨ ${fresh} nouvelle${fresh > 1 ? 's' : ''} sur ${cards.length}`];
  if (fragments > 0) parts.push(`🧩 +${fragments} fragment${fragments > 1 ? 's' : ''}`);
  if (expeditions > 0) parts.push(`🗺️ +${expeditions} expédition${expeditions > 1 ? 's' : ''} bonus`);
  if (tag) parts.push(tag);
  return `-# ${parts.join('  ·  ')}`;
}

export function packPublication(opening: PackOpeningRecord, withStrip: boolean): ContainerBuilder {
  const cards = openedCards(opening);
  const { emoji, label } = peakHuntersGateway.tierMeta(opening.tier);
  const accent = peakHuntersGateway.rarityMeta(peakHuntersGateway.highestRarity(cards.map(card => card.rarity))).color;

  const container = new ContainerBuilder()
    .setAccentColor(accent)
    .addTextDisplayComponents(text => text.setContent(`## ${emoji} Pack ${label}\n-# <@${opening.userId}> a ouvert un pack dans le camp de base`));

  if (withStrip) {
    container.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${publicationFileName(opening)}`)),
    );
  }

  return container
    .addTextDisplayComponents(text => text.setContent(`${publicationSignature(opening)}\n${totalsLine(cards, withStrip ? undefined : publicationTag(opening))}`))
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(launchButtonId({ view: 'packs', params: {} }))
          .setLabel('Ouvrir mes packs')
          .setEmoji('📦')
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId(launchButtonId({ view: 'collection', params: { user: opening.userId } }))
          .setLabel('Voir sa collection')
          .setEmoji('🏔️')
          .setStyle(ButtonStyle.Secondary),
      ),
    );
}
