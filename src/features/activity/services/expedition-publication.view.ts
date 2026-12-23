import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder } from 'discord.js';
import { peakHuntersGateway, type PeakHuntersCardDraw } from '../../../shared/peak-hunters';
import type { ExpeditionTierName } from '../activity.types';
import { launchButtonId } from '../activity-views';
import { batchHighlight, rarityRank, summarizeBatch } from './expedition-batch';
import { expeditionQuickLaunchId } from './expedition-quick-launch';

export interface LaunchedExpedition {
  userId: string;
  tier: ExpeditionTierName;
  cards: PeakHuntersCardDraw[];
}

const plural = (count: number, words: string) => `${count} ${words.replace(/\S+/g, word => `${word}${count > 1 ? 's' : ''}`)}`;

function bonusLine(expeditionsAwarded: number): string {
  return expeditionsAwarded > 0 ? ` · 🗺️ +${plural(expeditionsAwarded, 'expédition')}` : '';
}

function outcomeLine(card: PeakHuntersCardDraw): string {
  const status = card.isDuplicate ? `🔁 Doublon · +${plural(card.fragmentsGained, 'fragment')} 🧩` : '✨ Nouvelle découverte';
  return `${status}${bonusLine(card.expeditionsAwarded)}`;
}

function mountainLine(card: PeakHuntersCardDraw): string {
  const rarity = peakHuntersGateway.rarityMeta(card.rarity);
  const { mountain } = card;
  const flags = mountain.flags.length ? ` ${mountain.flags.join(' ')}` : '';
  return `${rarity.emoji} **${mountain.mountainLabel}**${flags} · ${mountain.altitude} · ${rarity.label}`;
}

function batchLines(cards: PeakHuntersCardDraw[], highlight: PeakHuntersCardDraw): string {
  const summary = summarizeBatch(cards);
  const discoveries = cards.filter(card => !card.isDuplicate).sort((a, b) => rarityRank(b.rarity) - rarityRank(a.rarity));
  const lines = discoveries.length
    ? [`✨ **${plural(discoveries.length, 'nouvelle découverte')}**`, ...discoveries.map(mountainLine)]
    : [`Meilleur tirage : ${mountainLine(highlight)}`];
  if (summary.duplicates > 0) {
    lines.push(`🔁 ${plural(summary.duplicates, 'doublon')} · +${plural(summary.fragmentsGained, 'fragment')} 🧩${bonusLine(summary.expeditionsAwarded)}`);
  }
  return lines.join('\n');
}

function quickButtons(userId: string, tier: ExpeditionTierName): ActionRowBuilder<ButtonBuilder> {
  const tierMeta = peakHuntersGateway.tierMeta(tier);
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(expeditionQuickLaunchId(tier)).setLabel(`Lancer ${tierMeta.label}`).setEmoji(tierMeta.emoji).setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(launchButtonId({ view: 'collection', params: { user: userId } }))
      .setLabel('Voir sa collection')
      .setEmoji('🃏')
      .setStyle(ButtonStyle.Secondary),
  );
}

export function expeditionPublication({ userId, tier, cards }: LaunchedExpedition, { buttons }: { buttons: boolean }): ContainerBuilder {
  const highlight = batchHighlight(cards);
  if (!highlight) throw new Error('Expédition sans tirage à publier');
  const tierMeta = peakHuntersGateway.tierMeta(tier);
  const batch = cards.length > 1;

  const container = new ContainerBuilder()
    .setAccentColor(peakHuntersGateway.rarityMeta(highlight.rarity).color)
    .addTextDisplayComponents(text =>
      text.setContent(
        batch
          ? `## ${tierMeta.emoji} ${cards.length} expéditions ${tierMeta.label}\n-# <@${userId}> revient de ${cards.length} expéditions`
          : `## ${tierMeta.emoji} Expédition ${tierMeta.label}\n-# <@${userId}> revient d'expédition`,
      ),
    )
    .addTextDisplayComponents(text => text.setContent(batch ? batchLines(cards, highlight) : `${mountainLine(highlight)}\n${outcomeLine(highlight)}`));

  if (highlight.mountain.image) {
    container.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(highlight.mountain.image)));
  }
  if (buttons) container.addActionRowComponents(quickButtons(userId, tier));
  return container;
}
