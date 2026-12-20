import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder } from 'discord.js';
import { peakHuntersGateway, type PeakHuntersCardDraw } from '../../../shared/peak-hunters';
import type { ExpeditionTierName } from '../activity.types';
import { launchButtonId } from '../activity-views';

export interface LaunchedExpedition {
  userId: string;
  tier: ExpeditionTierName;
  card: PeakHuntersCardDraw;
}

const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? 's' : ''}`;

function outcomeLine(card: PeakHuntersCardDraw): string {
  const status = card.isDuplicate ? `🔁 Doublon · +${plural(card.fragmentsGained, 'fragment')} 🧩` : '✨ Nouvelle découverte';
  const bonus = card.expeditionsAwarded > 0 ? ` · 🗺️ +${plural(card.expeditionsAwarded, 'expédition')}` : '';
  return `${status}${bonus}`;
}

function quickButtons(userId: string): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(launchButtonId({ view: 'expeditions', params: {} })).setLabel('Partir en expédition').setEmoji('🧭').setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(launchButtonId({ view: 'collection', params: { user: userId } }))
      .setLabel('Voir sa collection')
      .setEmoji('🏔️')
      .setStyle(ButtonStyle.Secondary),
  );
}

export function expeditionPublication({ userId, tier, card }: LaunchedExpedition, { buttons }: { buttons: boolean }): ContainerBuilder {
  const tierMeta = peakHuntersGateway.tierMeta(tier);
  const rarity = peakHuntersGateway.rarityMeta(card.rarity);
  const { mountain } = card;
  const flags = mountain.flags.length ? ` ${mountain.flags.join(' ')}` : '';

  const container = new ContainerBuilder()
    .setAccentColor(rarity.color)
    .addTextDisplayComponents(text =>
      text.setContent(`## ${tierMeta.emoji} Expédition ${tierMeta.label}\n-# <@${userId}> revient d'expédition`),
    )
    .addTextDisplayComponents(text =>
      text.setContent(`${rarity.emoji} **${mountain.mountainLabel}**${flags} · ${mountain.altitude} · ${rarity.label}\n${outcomeLine(card)}`),
    );

  if (mountain.image) {
    container.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(mountain.image)));
  }
  if (buttons) container.addActionRowComponents(quickButtons(userId));
  return container;
}
