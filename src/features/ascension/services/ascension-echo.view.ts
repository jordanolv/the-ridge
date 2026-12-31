import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MessageFlags,
  TextDisplayBuilder,
  type MessageCreateOptions,
} from 'discord.js';
import { activityLaunchButtonId } from '../../../shared/activity/launch-button';
import { characterById, DEFAULT_CHARACTER_ID } from '../characters';
import { formatRunTime } from '../game/run-time';

export const ASCENSION_PB_ACCENT = 0x4db2f0;
export const ASCENSION_RECORD_ACCENT = 0xf1c40f;

export interface AscensionRecordAnnouncement {
  courseId: string;
  courseName: string;
  difficulty: string;
  userId: string;
  rank: number;
  timeMs: number;
  previousBestMs: number | null;
  players: number;
  characterId: string;
  serverRecord: boolean;
  previousServerBestMs: number | null;
  dethronedUserId: string | null;
}

export interface AscensionEchoViewOptions {
  showButton: boolean;
}

function formatGain(previousMs: number | null, currentMs: number): string {
  if (previousMs === null || previousMs <= currentMs) return '';
  const deltaSeconds = ((previousMs - currentMs) / 1000).toFixed(2).replace('.', ',');
  return ` (−${deltaSeconds} s)`;
}

function summaryLine(record: AscensionRecordAnnouncement): string {
  const time = `\`${formatRunTime(record.timeMs)}\``;
  if (record.serverRecord) {
    const gain = formatGain(record.previousServerBestMs, record.timeMs);
    if (record.dethronedUserId) {
      return `<@${record.userId}> détrône <@${record.dethronedUserId}> sur **${record.courseName}** en ${time}${gain} !`;
    }
    if (record.previousServerBestMs !== null) {
      return `<@${record.userId}> améliore son record du serveur sur **${record.courseName}** en ${time}${gain} !`;
    }
    return `<@${record.userId}> signe le premier record du serveur sur **${record.courseName}** en ${time} !`;
  }

  const gain = formatGain(record.previousBestMs, record.timeMs);
  if (record.previousBestMs !== null) {
    return `<@${record.userId}> bat son record perso sur **${record.courseName}** en ${time}${gain} !`;
  }
  return `<@${record.userId}> signe son premier chrono sur **${record.courseName}** en ${time} !`;
}

export function ascensionRecordCard(
  record: AscensionRecordAnnouncement,
  { showButton }: AscensionEchoViewOptions,
): ContainerBuilder {
  const title = record.serverRecord
    ? `## 👑 Nouveau record du serveur — ${record.courseName}`
    : `## 🧗 Nouveau record perso — ${record.courseName}`;
  const character = (characterById(record.characterId) ?? characterById(DEFAULT_CHARACTER_ID))!.name;
  const playersLabel = `${record.players} grimpeur${record.players > 1 ? 's' : ''}`;
  const meta = `-# ${record.difficulty} · ${character} · #${record.rank} sur ${playersLabel}`;

  const container = new ContainerBuilder()
    .setAccentColor(record.serverRecord ? ASCENSION_RECORD_ACCENT : ASCENSION_PB_ACCENT)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent([title, summaryLine(record), meta].join('\n')));

  if (showButton) {
    container.addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(activityLaunchButtonId('ascension', { course: record.courseId }))
          .setLabel(`Grimper ${record.courseName}`)
          .setEmoji('🧗')
          .setStyle(ButtonStyle.Secondary),
      ),
    );
  }
  return container;
}

export function ascensionRecordPayload(
  record: AscensionRecordAnnouncement,
  options: AscensionEchoViewOptions,
): MessageCreateOptions {
  return {
    components: [ascensionRecordCard(record, options)],
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { parse: [] },
  };
}
