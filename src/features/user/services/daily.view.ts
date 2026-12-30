import {
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
} from 'discord.js';
import { activityLaunchButtonId } from '../../../shared/activity/launch-button';
import { getBranding } from '../../../shared/config/branding';
import { bannerGallery, optionalBanner } from '../../../shared/discord/banners';
import type { PanelFile } from '../../../shared/discord/panel-messages';
import { rc } from '../../../shared/economy/currency';
import type { DailyClaimOutcome, DailyClaimRejection, DailyStatusSnapshot } from './daily.service';

export const DAILY_ACCENT = 0x4db2f0;

const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? 's' : ''}`;
const days = (count: number) => plural(count, 'jour');
const timestamp = (ms: number, style: 'R' | 't') => `<t:${Math.floor(ms / 1000)}:${style}>`;

export function nextStreakMilestone(milestones: readonly number[], streak: number): number | null {
  const ahead = milestones.filter(milestone => milestone > streak);
  return ahead.length > 0 ? Math.min(...ahead) : null;
}

export function dailyRefusalMessage(rejection: DailyClaimRejection): string {
  if (rejection.reason === 'no-account') return '❌ Ton profil n’existe pas encore : écris un message sur le serveur puis réessaie.';
  return `⏰ Daily déjà récupéré aujourd’hui. Le prochain arrive ${timestamp(rejection.status.nextAvailableAt ?? Date.now(), 'R')}.`;
}

function streakLine(status: DailyStatusSnapshot): string {
  const next = status.nextAvailableAt ? ` · prochain daily ${timestamp(status.nextAvailableAt, 'R')}` : '';
  return `-# Série de ${days(status.streak)}${next}`;
}

function mountainLines(mountain: NonNullable<DailyClaimOutcome['mountain']>): string {
  const { rarityEmoji, rarityLabel, mountainLabel, isDuplicate, fragmentsGained, expeditionsAwarded, expeditionsSummary } = mountain;
  const lines = [
    `${rarityEmoji} **${mountainLabel}** · ${rarityLabel}`,
    isDuplicate ? `🔁 Déjà dans ta collection : +${plural(fragmentsGained, 'fragment')} 🧩` : '✅ Nouveau sommet dans ta collection !',
  ];
  if (expeditionsAwarded > 0) lines.push(`→ +${plural(expeditionsAwarded, 'expédition')} ${expeditionsSummary}`);
  return lines.join('\n');
}

function milestoneLine(result: DailyClaimOutcome, nextMilestone: number | null): string | null {
  const announced = result.streakHighlight?.status === 'published' || result.streakHighlight?.status === 'duplicate';
  if (announced) return `🔥 Palier de **${days(result.status.streak)}** atteint : la Vie du serveur l’annonce.`;
  if (nextMilestone === null) return null;
  return `Encore ${days(nextMilestone - result.status.streak)} pour le palier **${days(nextMilestone)}** : la Vie du serveur l’annoncera.`;
}

function dailyButtons(): ButtonBuilder[] {
  return [
    new ButtonBuilder().setCustomId(activityLaunchButtonId('home')).setLabel(`Ouvrir ${getBranding().brandName}`).setEmoji('🚀').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(activityLaunchButtonId('inventory')).setLabel('Inventaire').setEmoji('🎒').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(activityLaunchButtonId('shop')).setLabel('Boutique').setEmoji('🛒').setStyle(ButtonStyle.Secondary),
  ];
}

const text = (content: string) => new TextDisplayBuilder().setContent(content);
const separator = () => new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small);

export interface DailyCard {
  container: ContainerBuilder;
  /** La bannière citée par la carte, à joindre au message ; vide si elle est illisible. */
  files: PanelFile[];
}

export function dailyRewardCard(result: DailyClaimOutcome, nextMilestone: number | null = null, banner: PanelFile | null = optionalBanner('daily')): DailyCard {
  const gains = `## +${result.money} ${rc()}  ·  +${result.xp} XP  ·  🔥 ${result.status.streak}`;
  const labels = '-# monnaie  ·  expérience  ·  jours d’affilée';
  const card = new ContainerBuilder().setAccentColor(DAILY_ACCENT);
  if (banner) card.addMediaGalleryComponents(bannerGallery('daily', banner));
  card
    .addTextDisplayComponents(text(`# 🎁 Daily récupéré\n${streakLine(result.status)}`))
    .addSeparatorComponents(separator())
    .addTextDisplayComponents(text(`${gains}\n${labels}`));

  if (result.expeditions.count > 0) card.addTextDisplayComponents(text(`🗺️ +${plural(result.expeditions.count, 'expédition')} ${result.expeditions.summary}`));
  if (result.mountain) {
    card
      .addTextDisplayComponents(text(mountainLines(result.mountain)))
      .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(result.mountain.image)));
  }

  const closing = [result.story ? `*${result.story}*` : null, milestoneLine(result, nextMilestone)].filter(Boolean).join('\n\n');
  if (closing) card.addSeparatorComponents(separator()).addTextDisplayComponents(text(closing));

  card.addActionRowComponents(row => row.addComponents(...dailyButtons()));
  return { container: card, files: banner ? [banner] : [] };
}

export function dailyRefusalCard(rejection: DailyClaimRejection): ContainerBuilder {
  const card = new ContainerBuilder().setAccentColor(DAILY_ACCENT);
  if (rejection.reason === 'no-account') return card.addTextDisplayComponents(text(dailyRefusalMessage(rejection)));
  return card.addTextDisplayComponents(text(`### ⏰ Daily déjà récupéré\n${streakLine(rejection.status)}`));
}
