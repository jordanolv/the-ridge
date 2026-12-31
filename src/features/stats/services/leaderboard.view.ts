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
import { peakHuntersGateway, type MountainRarity } from '../../../shared/peak-hunters';
import UserModel from '../../user/models/user.model';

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

const RARITY_ORDER: readonly MountainRarity[] = ['legendary', 'epic', 'rare', 'common'];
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
}

export interface LeaderboardData {
  type: LeaderboardType;
  entries: readonly LeaderboardEntry[];
  requesterId: string;
  totalMountains?: number;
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

function formatMemberName(displayName: string, isMe: boolean, audience: 'self' | 'public'): string {
  if (displayName.startsWith('<@')) return isMe && audience === 'self' ? `${displayName} *(toi)*` : displayName;
  const safe = escapeMarkdown(displayName);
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
  const name = formatMemberName(entry.displayName, isMe, audience);
  const rawScore = formatLeaderboardValue(type, entry.value, totalMountains);
  const score = rankIndex < 3 || isMe ? `**${rawScore}**` : rawScore;
  const detail = entry.detail ? ` · ${entry.detail}` : '';
  return `${badge} ${name} — ${score}${detail}`;
}

function gapSuffix(entries: readonly LeaderboardEntry[], rankIndex: number, type: LeaderboardType): string {
  const me = entries[rankIndex];
  if (rankIndex === 0) {
    const second = entries[1];
    if (!second) return '';
    const lead = me.value - second.value;
    return lead > 0 ? ` (+${formatLeaderboardDelta(type, lead)} sur #2)` : ' (à égalité avec #2)';
  }
  const ahead = entries[rankIndex - 1];
  const gap = ahead.value - me.value;
  return gap > 0 ? ` (à ${formatLeaderboardDelta(type, gap)} du #${rankIndex})` : ` (à égalité avec #${rankIndex})`;
}

function footerLine(
  data: LeaderboardData,
  audience: 'self' | 'public',
  navigation: boolean,
  page: number,
  totalPages: number,
): string {
  const rankIndex = data.entries.findIndex(entry => entry.userId === data.requesterId);
  let status: string;
  if (rankIndex === -1) {
    status = audience === 'public'
      ? `<@${data.requesterId}> n’apparaît pas encore dans ce classement`
      : 'Tu n’apparais pas encore dans ce classement';
  } else {
    const entry = data.entries[rankIndex];
    const score = formatLeaderboardValue(data.type, entry.value, data.totalMountains);
    const gap = gapSuffix(data.entries, rankIndex, data.type);
    status = audience === 'public'
      ? `<@${data.requesterId}> est **#${rankIndex + 1}** · **${score}**${gap}`
      : `Ton rang : **#${rankIndex + 1}** · **${score}**${gap}`;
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
  } else {
    subtitle = `Rangs #${startIndex + 1} à #${endIndex} sur ${formatNumber(totalEntries)} membres classés`;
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
  const totalEntries = data.entries.length;
  const totalPages = totalPagesOf(totalEntries);
  const currentPage = clampPage(page, totalPages);
  const start = (currentPage - 1) * LEADERBOARD_PAGE_SIZE;
  const pageEntries = data.entries.slice(start, start + LEADERBOARD_PAGE_SIZE);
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

function getArcadeWins(user: { stats?: { arcade?: Record<string, { wins?: number } | undefined> } }): number {
  const arcade = user.stats?.arcade;
  return (arcade?.shifumi?.wins ?? 0)
    + (arcade?.puissance4?.wins ?? 0)
    + (arcade?.morpion?.wins ?? 0)
    + (arcade?.battle?.wins ?? 0);
}

interface RawRankedEntry {
  userId: string;
  fallbackName?: string;
  value: number;
  detail?: string;
}

async function fetchRawEntries(type: LeaderboardType): Promise<{ entries: RawRankedEntry[]; totalMountains?: number }> {
  if (type === 'mountains') {
    const ranking = await peakHuntersGateway.collectionRanking();
    const rarities = new Map(peakHuntersGateway.rarities().map(meta => [meta.id, meta.emoji]));
    return {
      totalMountains: ranking.totalMountains,
      entries: ranking.entries.map(entry => ({
        userId: entry.userId,
        value: entry.total,
        detail: RARITY_ORDER
          .filter(rarity => entry.byRarity[rarity] > 0)
          .map(rarity => `${rarities.get(rarity) ?? ''}×${entry.byRarity[rarity]}`)
          .join(' '),
      })),
    };
  }

  if (type === 'arcade') {
    const users = await UserModel.find({}, { _id: 0, discordId: 1, name: 1, 'stats.arcade': 1 }).lean();
    return {
      entries: users
        .map(user => ({ userId: user.discordId, fallbackName: user.name, value: getArcadeWins(user) }))
        .filter(entry => entry.value > 0)
        .sort((a, b) => b.value - a.value || a.userId.localeCompare(b.userId)),
    };
  }

  const fieldByType: Record<Exclude<LeaderboardType, 'arcade' | 'mountains'>, string> = {
    messages: 'stats.totalMsg',
    vocal: 'stats.voiceTime',
    streak: 'stats.dailyStreak',
    parties: 'stats.partyParticipated',
  };
  const field = fieldByType[type];
  const users = await UserModel.find({ [field]: { $gt: 0 } }, { _id: 0, discordId: 1, name: 1, [field]: 1 })
    .sort({ [field]: -1, discordId: 1 })
    .lean();

  const readValue = (user: { stats?: { totalMsg?: number; voiceTime?: number; dailyStreak?: number; partyParticipated?: number } }): number => {
    switch (type) {
      case 'messages':
        return user.stats?.totalMsg ?? 0;
      case 'vocal':
        return user.stats?.voiceTime ?? 0;
      case 'streak':
        return user.stats?.dailyStreak ?? 0;
      case 'parties':
        return user.stats?.partyParticipated ?? 0;
    }
  };

  return {
    entries: users.map(user => ({ userId: user.discordId, fallbackName: user.name, value: readValue(user) })).filter(entry => entry.value > 0),
  };
}

async function resolvePageDisplayNames(client: BotClient, entries: readonly RawRankedEntry[], page: number): Promise<LeaderboardEntry[]> {
  const totalPages = totalPagesOf(entries.length);
  const currentPage = clampPage(page, totalPages);
  const start = (currentPage - 1) * LEADERBOARD_PAGE_SIZE;
  const end = start + LEADERBOARD_PAGE_SIZE;

  const pageSlice = entries.slice(start, end);
  const resolved = await Promise.all(
    pageSlice.map(async entry => {
      try {
        const user = await client.users.fetch(entry.userId);
        return user.displayName || user.username;
      } catch {
        return entry.fallbackName || `<@${entry.userId}>`;
      }
    }),
  );

  return entries.map((entry, index) => ({
    userId: entry.userId,
    value: entry.value,
    detail: entry.detail,
    displayName: index >= start && index < end ? resolved[index - start] : (entry.fallbackName || `<@${entry.userId}>`),
  }));
}

export async function loadLeaderboardData(
  requester: User,
  client: BotClient,
  type: LeaderboardType,
  page = 1,
): Promise<LeaderboardData> {
  const { entries: raw, totalMountains } = await fetchRawEntries(type);
  const entries = await resolvePageDisplayNames(client, raw, page);
  return { type, entries, requesterId: requester.id, totalMountains };
}

export interface LeaderboardViewOptions extends LeaderboardRenderOptions {}

export async function buildLeaderboardCard(
  requester: User,
  client: BotClient,
  type: LeaderboardType,
  options: LeaderboardViewOptions = {},
): Promise<LeaderboardCard> {
  const data = await loadLeaderboardData(requester, client, type, options.page ?? 1);
  return renderLeaderboardCard(data, options);
}
