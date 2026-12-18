import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder } from 'discord.js';
import { EXPEDITION_TIER_CONFIG, RARITY_CONFIG } from '../../peak-hunters/constants/peak-hunters.constants';
import { highestRarity } from '../../peak-hunters/services/card-render';
import type { CardDraw } from '../../peak-hunters/services/mountain.service';
import { launchButtonId } from '../activity-views';
import { openedCards } from './opening-cards';
import type { PackOpeningRecord } from './pack-opening.store';

export const publicationFileName = (opening: Pick<PackOpeningRecord, 'openingId'>) => `pack-${opening.openingId}.webp`;

function cardLine(card: CardDraw): string {
  const { emoji, label } = RARITY_CONFIG[card.rarity];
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

/** L'image porte l'identifiant de l'ouverture ; sans image, le message est reconnu à son auteur, son membre et ses cartes. */
export function isPublicationOf(message: PostedMessage, opening: PackOpeningRecord, botId: string): boolean {
  if (message.authorId !== botId || message.createdAt < opening.createdAt.getTime()) return false;
  if (message.attachmentNames.includes(publicationFileName(opening))) return true;
  return message.text.includes(`<@${opening.userId}>`) && message.text.includes(publicationSignature(opening));
}

function totalsLine(cards: CardDraw[]): string {
  const fresh = cards.filter(card => !card.isDuplicate).length;
  const fragments = cards.reduce((sum, card) => sum + card.fragmentsGained, 0);
  const expeditions = cards.reduce((sum, card) => sum + card.expeditionsAwarded, 0);
  const parts = [`✨ ${fresh} nouvelle${fresh > 1 ? 's' : ''} sur ${cards.length}`];
  if (fragments > 0) parts.push(`🧩 +${fragments} fragment${fragments > 1 ? 's' : ''}`);
  if (expeditions > 0) parts.push(`🗺️ +${expeditions} expédition${expeditions > 1 ? 's' : ''} bonus`);
  return `-# ${parts.join('  ·  ')}`;
}

export function packPublication(opening: PackOpeningRecord, withStrip: boolean): ContainerBuilder {
  const cards = openedCards(opening);
  const { emoji, label } = EXPEDITION_TIER_CONFIG[opening.tier];

  const container = new ContainerBuilder()
    .setAccentColor(RARITY_CONFIG[highestRarity(cards)].color)
    .addTextDisplayComponents(text => text.setContent(`## ${emoji} Pack ${label}\n-# <@${opening.userId}> a ouvert un pack dans le camp de base`));

  if (withStrip) {
    container.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${publicationFileName(opening)}`)),
    );
  }

  return container
    .addTextDisplayComponents(text => text.setContent(`${publicationSignature(opening)}\n${totalsLine(cards)}`))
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
