import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, SeparatorSpacingSize } from 'discord.js';
import { withBanner } from '../../../shared/discord/banners';
import type { PanelFile } from '../../../shared/discord/panel-messages';
import { gamesHubButtonId } from '../games-hub-ids';
import { HUB_GAME_LABELS, type HubGame } from '../games-hub.types';

export const DAY_LABELS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
const ACCENT_COLOR = 0xf4a261;

export interface GamesHubPanelData {
  today: string;
  /** Lundi → dimanche, `game` absent les jours sans jeu planifié. */
  week: { date: string; game: HubGame | null }[];
  gameHours: Record<HubGame, string>;
  quiz: { enabled: boolean; postHour: number; revealHour: number };
}

export function weekProgramLines(data: GamesHubPanelData): string[] {
  return data.week.map(({ date, game }, index) => {
    const day = DAY_LABELS[index] ?? date;
    if (date < data.today) return `-# ~~${day}~~`;
    const slot = game ? `${HUB_GAME_LABELS[game]} · ${data.gameHours[game]}` : '*repos*';
    return date === data.today ? `▶️ **${day} — aujourd'hui** · ${slot}` : `**${day}** · ${slot}`;
  });
}

export function todayLines(data: GamesHubPanelData): string[] {
  const game = data.week.find(day => day.date === data.today)?.game ?? null;
  const lines = [game ? `${HUB_GAME_LABELS[game]} · ${data.gameHours[game]}` : '😴 Pas de jeu du midi aujourd’hui'];
  if (data.quiz.enabled) lines.push(`❓ Quiz du jour · ${data.quiz.postHour}h, réponses à ${data.quiz.revealHour}h`);
  return lines;
}

export function gamesHubButtons(): ButtonBuilder[] {
  return [
    new ButtonBuilder().setCustomId(gamesHubButtonId('winners')).setLabel('Gagnants').setEmoji('🏆').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(gamesHubButtonId('quiz')).setLabel('Réponses du quiz').setEmoji('❓').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(gamesHubButtonId('faq')).setLabel('FAQ / Règles').setEmoji('📖').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(gamesHubButtonId('notifications')).setLabel('Notifications').setEmoji('🔔').setStyle(ButtonStyle.Secondary),
  ];
}

export function gamesHubPanel(data: GamesHubPanelData, banner: PanelFile | null = null): ContainerBuilder {
  return withBanner(new ContainerBuilder().setAccentColor(ACCENT_COLOR), 'jeux', banner)
    .addTextDisplayComponents(text =>
      text.setContent('## 🕹️ Les Jeux du Refuge\n-# Un jeu chaque midi et le Quiz du jour · le salon repart à zéro chaque nuit à minuit'),
    )
    .addSeparatorComponents(separator => separator.setDivider(true).setSpacing(SeparatorSpacingSize.Small))
    .addTextDisplayComponents(text => text.setContent(['### ⭐ Aujourd’hui', ...todayLines(data)].join('\n')))
    .addSeparatorComponents(separator => separator.setDivider(false).setSpacing(SeparatorSpacingSize.Small))
    .addTextDisplayComponents(text => text.setContent(['### 📅 Programme de la semaine', ...weekProgramLines(data)].join('\n')))
    .addSeparatorComponents(separator => separator.setDivider(true).setSpacing(SeparatorSpacingSize.Small))
    .addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(gamesHubButtons()));
}
