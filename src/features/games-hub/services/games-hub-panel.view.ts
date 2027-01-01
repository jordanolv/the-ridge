import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, SeparatorSpacingSize } from 'discord.js';
import { withBanner } from '../../../shared/discord/banners';
import type { PanelFile } from '../../../shared/discord/panel-messages';
import { toParisDayYMD } from '../../../shared/time/day-split';
import { gamesHubButtonId } from '../games-hub-ids';
import { HUB_GAME_LABELS, type ActiveHubGame, type HubGame, type HubResult } from '../games-hub.types';
import { settledResults } from './games-hub-replies';

export const DAY_LABELS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
const ACCENT_COLOR = 0xf4a261;

export interface GamesHubPanelDay {
  date: string;
  game: HubGame | null;
  winnerId?: string | null;
}

export interface GamesHubPanelData {
  today: string;
  /** Lundi → dimanche, `game` absent les jours sans jeu planifié. */
  week: GamesHubPanelDay[];
  gameHours: Record<HubGame, string>;
  quiz: { enabled: boolean; postHour: number; revealHour: number };
}

export function withWeekWinners(
  week: readonly GamesHubPanelDay[],
  results: readonly HubResult[],
  active: readonly ActiveHubGame[],
  now: Date,
): GamesHubPanelDay[] {
  const settled = settledResults(results, active, now);
  return week.map(day => {
    const wins = settled.filter(result => result.rank === 1 && result.game === day.game && toParisDayYMD(result.at) === day.date);
    const latest = wins.reduce<HubResult | null>((best, result) => (!best || result.at.getTime() > best.at.getTime() ? result : best), null);
    return { ...day, winnerId: latest?.userId ?? null };
  });
}

export function weekProgramLines(data: GamesHubPanelData): string[] {
  return data.week.map(({ date, game, winnerId }, index) => {
    const day = DAY_LABELS[index] ?? date;
    const winner = game && winnerId ? ` · 🏆 <@${winnerId}>` : '';
    if (date < data.today) return game && winner ? `-# ~~${day}~~ · ${HUB_GAME_LABELS[game]}${winner}` : `-# ~~${day}~~`;
    const slot = game ? `${HUB_GAME_LABELS[game]} · ${data.gameHours[game]}` : '*repos*';
    return date === data.today ? `▶️ **${day} — aujourd'hui** · ${slot}${winner}` : `**${day}** · ${slot}${winner}`;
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
