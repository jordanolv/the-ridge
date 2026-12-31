import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  escapeMarkdown,
  SeparatorBuilder,
  SeparatorSpacingSize,
  StringSelectMenuBuilder,
  TextDisplayBuilder,
  User,
} from 'discord.js';
import { BotClient } from '../../../bot/client';
import { activityLaunchButtonId } from '../../../shared/activity/launch-button';
import { optionalBanner, withBanner } from '../../../shared/discord/banners';
import type { PanelFile } from '../../../shared/discord/panel-messages';
import { loadLeaderboardPageData, resolvePageDisplayNames, type RawRankedEntry } from './leaderboard.source';

export { resolvePageDisplayNames, type RawRankedEntry };

export const LEADERBOARD_TYPE = {
  MESSAGES: 'messages',
  VOCAL: 'vocal',
  STREAK: 'streak',
  MOUNTAINS: 'mountains',
  PARTIES: 'parties',
  ARCADE: 'arcade',
} as const;

export type LeaderboardType = (typeof LEADERBOARD_TYPE)[keyof typeof LEADERBOARD_TYPE];

export const LEADERBOARD_TYPES: readonly LeaderboardType[] = ['messages', 'vocal', 'streak', 'mountains', 'parties', 'arcade'];
export const LEADERBOARD_ACCENT = 0x4db2f0;
export const LEADERBOARD_PAGE_SIZE = 10;
export const LEADERBOARD_CATEGORY_SELECT_ID = 'leaderboard:category';

interface TypeConfig {
  label: string;
  emoji: string;
  description: string;
  activityBoard: string | null;
}

export const LEADERBOARD_CONFIG: Record<LeaderboardType, TypeConfig> = {
  messages: { label: 'Messages', emoji: '💬', description: 'Total de messages envoyés sur le serveur', activityBoard: 'messages' },
  vocal: { label: 'Temps Vocal', emoji: '🎤', description: 'Temps cumulé dans les salons vocaux', activityBoard: 'voice' },
  streak: { label: 'Streak', emoji: '🔥', description: 'Série actuelle de dailies consécutifs', activityBoard: 'streak' },
  mountains: { label: 'Expédition', emoji: '🏔️', description: 'Sommets débloqués dans la collection', activityBoard: 'mountains' },
  parties: { label: 'Soirées', emoji: '🎉', description: 'Participations aux soirées vocales', activityBoard: null },
  arcade: { label: 'Arcade', emoji: '🎮', description: 'Victoires cumulées aux mini-jeux', activityBoard: null },
};

const MEDALS = ['🥇', '🥈', '🥉'] as const;

export function isLeaderboardType(value: string | undefined): value is LeaderboardType {
  return typeof value === 'string' && (LEADERBOARD_TYPES as readonly string[]).includes(value);
}

export function leaderboardPageButtonId(direction: 'prev' | 'next', type: LeaderboardType, page: number): string {
  return `leaderboard:${direction}:${type}:${Math.max(1, Math.floor(page))}`;
}

export function parseLeaderboardButtonId(customId: string): { type: LeaderboardType; page: number } | null {
  const paged = /^leaderboard:(?:prev|next):([a-z]+):(\d+)$/.exec(customId);
  if (paged) {
    const [, type, rawPage] = paged;
    const page = Number.parseInt(rawPage, 10);
    return isLeaderboardType(type) && Number.isInteger(page) && page >= 1 ? { type, page } : null;
  }
  const legacy = /^leaderboard_([a-z]+)$/.exec(customId);
  if (legacy && isLeaderboardType(legacy[1])) return { type: legacy[1], page: 1 };
  return null;
}

export function parseLeaderboardSelectValue(value: string | undefined): LeaderboardType | null {
  return isLeaderboardType(value) ? value : null;
}

export function leaderboardActivityButtonId(type: LeaderboardType): string {
  const board = LEADERBOARD_CONFIG[type].activityBoard;
  return board ? activityLaunchButtonId('leaderboards', { board }) : activityLaunchButtonId('leaderboards');
}

export function formatNumber(value: number): string {
  return Math.round(value).toLocaleString('fr-FR');
}

export function formatVoiceTime(seconds: number): string {
  if (seconds <= 0) return '0 min';
  if (seconds < 60) return '< 1 min';
  const totalMinutes = Math.floor(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes} min`;
  if (minutes === 0) return `${formatNumber(hours)} h`;
  return `${formatNumber(hours)} h ${String(minutes).padStart(2, '0')}`;
}

export function formatLeaderboardValue(type: LeaderboardType, value: number, totalMountains?: number): string {
  switch (type) {
    case 'messages':
      return `${formatNumber(value)} msg`;
    case 'vocal':
      return formatVoiceTime(value);
    case 'streak':
      return `${formatNumber(value)} jour${value > 1 ? 's' : ''}`;
    case 'mountains':
      return totalMountains ? `${formatNumber(value)}/${formatNumber(totalMountains)}` : `${formatNumber(value)} montagne${value > 1 ? 's' : ''}`;
    case 'parties':
      return `${formatNumber(value)} soirée${value > 1 ? 's' : ''}`;
    case 'arcade':
      return `${formatNumber(value)} victoire${value > 1 ? 's' : ''}`;
  }
}

export function formatLeaderboardDelta(type: LeaderboardType, diff: number): string {
  if (type === 'mountains') return `${formatNumber(diff)} montagne${diff > 1 ? 's' : ''}`;
  return formatLeaderboardValue(type, diff);
}

export interface LeaderboardEntry {
  userId: string;
  displayName: string;
  value: number;
  detail?: string;
  isMentionFallback?: boolean;
}

export interface LeaderboardRequesterStanding {
  rank: number;
  value: number;
  neighborValue: number | null;
}

export interface LeaderboardData {
  type: LeaderboardType;
  entries: readonly LeaderboardEntry[];
  requesterId: string;
  totalMountains?: number;
  totalEntries?: number;
  page?: number;
  requesterStanding?: LeaderboardRequesterStanding | null;
}

export interface LeaderboardRenderOptions {
  page?: number;
  navigation?: boolean;
  audience?: 'self' | 'public';
  banner?: PanelFile | null;
  showActivityButton?: boolean;
}

export interface LeaderboardCard {
  container: ContainerBuilder;
  files: PanelFile[];
  page: number;
  totalPages: number;
}

export function totalPagesOf(totalEntries: number, pageSize = LEADERBOARD_PAGE_SIZE): number {
  return Math.max(1, Math.ceil(totalEntries / pageSize));
}

export function clampPage(page: number, totalPages: number): number {
  if (!Number.isFinite(page)) return 1;
  return Math.min(Math.max(1, Math.floor(page)), Math.max(1, totalPages));
}

const text = (content: string) => new TextDisplayBuilder().setContent(content);
const divider = () => new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small);

function sanitizeDisplayName(displayName: string): string {
  const singleLine = displayName.replace(/[\r\n]+/g, ' ').trim();
  const escaped = escapeMarkdown(singleLine, { maskedLink: true });
  return escaped
    .replace(/<([@#!&]|t:)/g, '<\u200b$1')
    .replace(/@(everyone|here)/gi, '@\u200b$1');
}

function formatMemberName(entry: LeaderboardEntry, isMe: boolean, audience: 'self' | 'public'): string {
  if (entry.isMentionFallback && entry.displayName === `<@${entry.userId}>`) {
    return isMe && audience === 'self' ? `${entry.displayName} *(toi)*` : entry.displayName;
  }
  const safe = sanitizeDisplayName(entry.displayName);
  if (!safe) {
    const mention = `<@${entry.userId}>`;
    return isMe && audience === 'self' ? `${mention} *(toi)*` : mention;
  }
  if (isMe) return audience === 'self' ? `**__${safe}__** *(toi)*` : `**__${safe}__**`;
  return `**${safe}**`;
}

function formatEntryLine(
  entry: LeaderboardEntry,
  rankIndex: number,
  type: LeaderboardType,
  requesterId: string,
  audience: 'self' | 'public',
  totalMountains?: number,
): string {
  const isMe = entry.userId === requesterId;
  const badge = rankIndex < 3 ? MEDALS[rankIndex] : `\`#${rankIndex + 1}\``;
  const name = formatMemberName(entry, isMe, audience);
  const rawScore = formatLeaderboardValue(type, entry.value, totalMountains);
  const score = rankIndex < 3 || isMe ? `**${rawScore}**` : rawScore;
  const detail = entry.detail ? ` · ${entry.detail}` : '';
  return `${badge} ${name} — ${score}${detail}`;
}

function resolveRequesterStanding(data: LeaderboardData): LeaderboardRequesterStanding | null {
  if (data.requesterStanding !== undefined) return data.requesterStanding;
  const rankIndex = data.entries.findIndex(entry => entry.userId === data.requesterId);
  if (rankIndex === -1) return null;
  const me = data.entries[rankIndex];
  const neighbor = rankIndex === 0 ? data.entries[1] : data.entries[rankIndex - 1];
  return {
    rank: rankIndex + 1,
    value: me.value,
    neighborValue: neighbor ? neighbor.value : null,
  };
}

function gapSuffix(standing: LeaderboardRequesterStanding, type: LeaderboardType): string {
  if (standing.neighborValue === null) return '';
  if (standing.rank === 1) {
    const lead = standing.value - standing.neighborValue;
    if (lead <= 0) return ' (à égalité avec #2)';
    if (type === 'vocal' && lead < 60) return ' (< 1 min d’avance sur #2)';
    return ` (+${formatLeaderboardDelta(type, lead)} sur #2)`;
  }
  const gap = standing.neighborValue - standing.value;
  return gap > 0
    ? ` (à ${formatLeaderboardDelta(type, gap)} du #${standing.rank - 1})`
    : ` (à égalité avec #${standing.rank - 1})`;
}

function footerLine(
  data: LeaderboardData,
  audience: 'self' | 'public',
  navigation: boolean,
  page: number,
  totalPages: number,
): string {
  const standing = resolveRequesterStanding(data);
  let status: string;
  if (!standing) {
    status = audience === 'public'
      ? `<@${data.requesterId}> n’apparaît pas encore dans ce classement`
      : 'Tu n’apparais pas encore dans ce classement';
  } else {
    const score = formatLeaderboardValue(data.type, standing.value, data.totalMountains);
    const gap = gapSuffix(standing, data.type);
    status = audience === 'public'
      ? `<@${data.requesterId}> est **#${standing.rank}** · **${score}**${gap}`
      : `Ton rang : **#${standing.rank}** · **${score}**${gap}`;
  }
  return navigation ? `-# ${status} · Page ${page}/${totalPages}` : `-# ${status}`;
}

function headerBlock(type: LeaderboardType, totalEntries: number, page: number, startIndex: number, endIndex: number): string {
  const { emoji, label } = LEADERBOARD_CONFIG[type];
  let subtitle: string;
  if (totalEntries === 0) {
    subtitle = 'Aucun membre classé pour le moment';
  } else if (page === 1 && totalEntries > LEADERBOARD_PAGE_SIZE) {
    subtitle = `Top ${LEADERBOARD_PAGE_SIZE} sur ${formatNumber(totalEntries)} membres classés`;
  } else if (page === 1) {
    subtitle = `${formatNumber(totalEntries)} membre${totalEntries > 1 ? 's' : ''} classé${totalEntries > 1 ? 's' : ''}`;
  } else if (startIndex + 1 === endIndex) {
    subtitle = `Rang #${formatNumber(startIndex + 1)} sur ${formatNumber(totalEntries)} membres classés`;
  } else {
    subtitle = `Rangs #${formatNumber(startIndex + 1)} à #${formatNumber(endIndex)} sur ${formatNumber(totalEntries)} membres classés`;
  }
  return `## ${emoji} ${label}\n-# ${subtitle}`;
}

function categorySelectRow(current: LeaderboardType): ActionRowBuilder<StringSelectMenuBuilder> {
  const active = LEADERBOARD_CONFIG[current];
  return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(LEADERBOARD_CATEGORY_SELECT_ID)
      .setPlaceholder(`Catégorie : ${active.label}`)
      .addOptions(
        LEADERBOARD_TYPES.map(key => ({
          label: LEADERBOARD_CONFIG[key].label,
          description: LEADERBOARD_CONFIG[key].description,
          emoji: LEADERBOARD_CONFIG[key].emoji,
          value: key,
          default: key === current,
        })),
      ),
  );
}

function controlsButtonRow(
  type: LeaderboardType,
  page: number,
  totalPages: number,
  showActivityButton: boolean,
): ActionRowBuilder<ButtonBuilder> | null {
  const buttons: ButtonBuilder[] = [];
  if (totalPages > 1) {
    buttons.push(
      new ButtonBuilder()
        .setCustomId(leaderboardPageButtonId('prev', type, Math.max(1, page - 1)))
        .setLabel('◀ Précédent')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(page <= 1),
      new ButtonBuilder()
        .setCustomId(leaderboardPageButtonId('next', type, Math.min(totalPages, page + 1)))
        .setLabel('Suivant ▶')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(page >= totalPages),
    );
  }
  if (showActivityButton) {
    buttons.push(
      new ButtonBuilder()
        .setCustomId(leaderboardActivityButtonId(type))
        .setLabel('Classements (app)')
        .setEmoji('📊')
        .setStyle(ButtonStyle.Secondary),
    );
  }
  return buttons.length > 0 ? new ActionRowBuilder<ButtonBuilder>().addComponents(...buttons) : null;
}

export function renderLeaderboardCard(
  data: LeaderboardData,
  {
    page = 1,
    navigation = true,
    audience = 'self',
    banner = audience === 'public' ? null : optionalBanner('leaderboard'),
    showActivityButton = false,
  }: LeaderboardRenderOptions = {},
): LeaderboardCard {
  const totalEntries = data.totalEntries ?? data.entries.length;
  const totalPages = totalPagesOf(totalEntries);
  const currentPage = clampPage(data.page ?? page, totalPages);
  const start = (currentPage - 1) * LEADERBOARD_PAGE_SIZE;
  const pageEntries = data.totalEntries !== undefined
    ? data.entries.slice(0, LEADERBOARD_PAGE_SIZE)
    : data.entries.slice(start, start + LEADERBOARD_PAGE_SIZE);
  const end = start + pageEntries.length;

  const container = withBanner(new ContainerBuilder().setAccentColor(LEADERBOARD_ACCENT), 'leaderboard', banner)
    .addTextDisplayComponents(text(headerBlock(data.type, totalEntries, currentPage, start, end)))
    .addSeparatorComponents(divider());

  if (pageEntries.length === 0) {
    container.addTextDisplayComponents(text('*Aucune donnée disponible pour cette catégorie.*'));
  } else if (currentPage === 1) {
    const podium = pageEntries
      .slice(0, 3)
      .map((entry, idx) => formatEntryLine(entry, idx, data.type, data.requesterId, audience, data.totalMountains));
    container.addTextDisplayComponents(text(podium.join('\n')));

    const rest = pageEntries
      .slice(3)
      .map((entry, idx) => formatEntryLine(entry, idx + 3, data.type, data.requesterId, audience, data.totalMountains));
    if (rest.length > 0) {
      container.addSeparatorComponents(divider()).addTextDisplayComponents(text(rest.join('\n')));
    }
  } else {
    const lines = pageEntries.map((entry, idx) => formatEntryLine(entry, start + idx, data.type, data.requesterId, audience, data.totalMountains));
    container.addTextDisplayComponents(text(lines.join('\n')));
  }

  container
    .addSeparatorComponents(divider())
    .addTextDisplayComponents(text(footerLine(data, audience, navigation, currentPage, totalPages)));

  if (navigation) {
    container.addActionRowComponents(categorySelectRow(data.type));
    const buttonRow = controlsButtonRow(data.type, currentPage, totalPages, showActivityButton);
    if (buttonRow) container.addActionRowComponents(buttonRow);
  }

  return { container, files: banner ? [banner] : [], page: currentPage, totalPages };
}

export async function loadLeaderboardData(
  requester: User,
  client: BotClient,
  type: LeaderboardType,
  page = 1,
): Promise<LeaderboardData> {
  return loadLeaderboardPageData(requester, client, type, page, LEADERBOARD_PAGE_SIZE);
}
