import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, escapeMarkdown, SeparatorSpacingSize } from 'discord.js';
import { activityLaunchButtonId } from '../../../shared/activity/launch-button';
import type { AscensionCourseRecords, AscensionRecordLine } from '../refuge-records.types';

export const ASCENSION_VIEW_ID = 'ascension';

const PLACE_MARKERS: Record<number, string> = { 1: '👑', 2: '🥈', 3: '🥉' };

const placeMarker = (rank: number) => PLACE_MARKERS[rank] ?? `**${rank}.**`;

const safeName = (name: string) => escapeMarkdown(name).replace(/@/g, '@\u200b');

const since = (date: Date | null) => (date ? ` · <t:${Math.floor(date.getTime() / 1000)}:R>` : '');

function recordLine(line: AscensionRecordLine): string {
  const holder = `${placeMarker(line.rank)} **${safeName(line.displayName)}** · ${line.characterName} — \`${line.time}\``;
  return line.rank === 1 ? holder + since(line.achievedAt) : holder;
}

function courseBlock(course: AscensionCourseRecords): string {
  const heading = `**⛰️ ${course.name}** · ${course.difficulty}`;
  const lines = course.top.length ? course.top.map(recordLine) : ['-# Aucun chrono pour l’instant : la voie est libre.'];
  return [heading, ...lines].join('\n');
}

const hasRecords = (courses: readonly AscensionCourseRecords[]) => courses.some(course => course.top.length > 0);

export function ascensionRecordsPanel(courses: readonly AscensionCourseRecords[]): ContainerBuilder {
  const container = new ContainerBuilder();
  if (!hasRecords(courses)) {
    container.addTextDisplayComponents(text =>
      text.setContent(['## 🧗 Records Ascension', 'Aucun record pour l’instant.', '-# Lance Ascension et signe le premier chrono : il s’affichera ici.'].join('\n')),
    );
  } else {
    container.addTextDisplayComponents(text => text.setContent(['## 🧗 Records Ascension', '-# 👑 record absolu de chaque voie, suivi du podium.'].join('\n')));
    for (const course of courses) {
      container
        .addSeparatorComponents(separator => separator.setDivider(false).setSpacing(SeparatorSpacingSize.Small))
        .addTextDisplayComponents(text => text.setContent(courseBlock(course)));
    }
  }
  return container
    .addSeparatorComponents(separator => separator.setDivider(false).setSpacing(SeparatorSpacingSize.Small))
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId(activityLaunchButtonId(ASCENSION_VIEW_ID)).setLabel('Jouer à Ascension').setEmoji('🧗').setStyle(ButtonStyle.Primary),
      ),
    );
}
