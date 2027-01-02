import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, SeparatorSpacingSize } from 'discord.js';
import { withBanner } from '../../../shared/discord/banners';
import type { PanelFile } from '../../../shared/discord/panel-messages';
import { toParisDayYMD } from '../../../shared/time/day-split';
import { gamesHubButtonId } from '../games-hub-ids';
import { HUB_GAME_LABELS, type ActiveHubGame, type HubGame, type HubResult } from '../games-hub.types';
import { medal, settledResults } from './games-hub-replies';

export const DAY_LABELS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
const ACCENT_COLOR = 0xf4a261;

export interface DayWinner {
  userId: string;
  rank: number;
}

export interface GamesHubPanelDay {
  date: string;
  game: HubGame | null;
  /** Par rang puis par heure, un membre une seule fois à sa meilleure place. */
  winners?: DayWinner[];
}

export interface GamesHubPanelData {
  today: string;
  /** Lundi → dimanche, `game` absent les jours sans jeu planifié. */
  week: GamesHubPanelDay[];
  gameHours: Record<HubGame, string>;
  quiz: { enabled: boolean; postHour: number; revealHour: number };
}

function dayWinners(results: readonly HubResult[]): DayWinner[] {
  const ordered = [...results].sort((a, b) => a.rank - b.rank || a.at.getTime() - b.at.getTime());
  const seen = new Set<string>();
  return ordered.flatMap(({ userId, rank }) => (seen.has(userId) ? [] : (seen.add(userId), [{ userId, rank }])));
}

export function withWeekWinners(
  week: readonly GamesHubPanelDay[],
  results: readonly HubResult[],
  active: readonly ActiveHubGame[],
  now: Date,
): GamesHubPanelDay[] {
  const settled = settledResults(results, active, now);
  return week.map(day => ({
    ...day,
    winners: dayWinners(settled.filter(result => result.game === day.game && toParisDayYMD(result.at) === day.date)),
  }));
}

const mention = (userId: string) => `<@${userId}>`;

function pastWinnersText(winners: readonly DayWinner[]): string {
  if (winners.some(winner => winner.rank > 1)) return winners.map(winner => `${medal(winner.rank)} ${mention(winner.userId)}`).join(' · ');
  return `🏆 ${winners.map(winner => mention(winner.userId)).join(', ')}`;
}

function todayWinnerText(winners: readonly DayWinner[]): string {
  const champion = winners.filter(winner => winner.rank === 1).at(-1);
  return champion ? ` · 🏆 ${mention(champion.userId)}` : '';
}

export function weekProgramLines(data: GamesHubPanelData): string[] {
  return data.week.map(({ date, game, winners = [] }, index) => {
    const day = DAY_LABELS[index] ?? date;
    if (date < data.today) return game && winners.length ? `-# ~~${day}~~ · ${HUB_GAME_LABELS[game]} · ${pastWinnersText(winners)}` : `-# ~~${day}~~`;
    const slot = game ? `${HUB_GAME_LABELS[game]} · ${data.gameHours[game]}` : '*repos*';
    if (date !== data.today) return `**${day}** · ${slot}`;
    return `▶️ **${day} — aujourd'hui** · ${slot}${game ? todayWinnerText(winners) : ''}`;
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
