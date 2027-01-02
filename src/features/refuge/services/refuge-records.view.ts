import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, escapeMarkdown, SeparatorSpacingSize } from 'discord.js';
import { activityLaunchButtonId } from '../../../shared/activity/launch-button';
import type { AscensionCourseRecords, AscensionRecordLine } from '../refuge-records.types';

export const ASCENSION_VIEW_ID = 'ascension';

const PLACE_MARKERS: Record<number, string> = { 1: '👑', 2: '🥈', 3: '🥉' };

const placeMarker = (rank: number) => PLACE_MARKERS[rank] ?? `**${rank}.**`;

const safeName = (name: string) => escapeMarkdown(name).replace(/@/g, '@\u200b');

const since = (date: Date | null) => (date ? ` · <t:${Math.floor(date.getTime() / 1000)}:R>` : '');

type CharacterEmoji = (characterId: string) => string | undefined;

function recordLine(line: AscensionRecordLine, emoji: CharacterEmoji): string {
  const bust = emoji(line.characterId);
  const holder = `${bust ? bust + ' ' : ''}${placeMarker(line.rank)} **${safeName(line.displayName)}** · ${line.characterName} — \`${line.time}\``;
  return line.rank === 1 ? holder + since(line.achievedAt) : holder;
}

function courseBlock(course: AscensionCourseRecords, emoji: CharacterEmoji): string {
  const heading = `**⛰️ ${course.name}** · ${course.difficulty}`;
  const lines = course.top.length ? course.top.map(line => recordLine(line, emoji)) : ['-# Aucun chrono pour l’instant : la voie est libre.'];
  return [heading, ...lines].join('\n');
}

export const MAX_SHOWN_COURSES = 4;

const hasRecords = (courses: readonly AscensionCourseRecords[]) => courses.some(course => course.top.length > 0);

function shownCourses(courses: readonly AscensionCourseRecords[]): readonly AscensionCourseRecords[] {
  const kept = new Set([...courses.filter(course => course.top.length), ...courses.filter(course => !course.top.length)].slice(0, MAX_SHOWN_COURSES));
  return courses.filter(course => kept.has(course));
}

function boardText(courses: readonly AscensionCourseRecords[], emoji: CharacterEmoji): string {
  const shown = shownCourses(courses);
  const hidden = courses.length - shown.length;
  const more = hidden > 0 ? [`-# + ${hidden} autre${hidden > 1 ? 's' : ''} voie${hidden > 1 ? 's' : ''} à découvrir dans Ascension.`] : [];
  return [...shown.map(course => courseBlock(course, emoji)), ...more].join('\n\n');
}

export function ascensionRecordsPanel(courses: readonly AscensionCourseRecords[], emoji: CharacterEmoji = () => undefined): ContainerBuilder {
  const container = new ContainerBuilder();
  if (!hasRecords(courses)) {
    container.addTextDisplayComponents(text =>
      text.setContent(['## 🧗 Records Ascension', 'Aucun record pour l’instant.', '-# Lance Ascension et signe le premier chrono : il s’affichera ici.'].join('\n')),
    );
  } else {
    container
      .addTextDisplayComponents(text => text.setContent(['## 🧗 Records Ascension', '-# 👑 record absolu de chaque voie, suivi du podium.'].join('\n')))
      .addSeparatorComponents(separator => separator.setDivider(false).setSpacing(SeparatorSpacingSize.Small))
      .addTextDisplayComponents(text => text.setContent(boardText(courses, emoji)));
  }
  return container
    .addSeparatorComponents(separator => separator.setDivider(false).setSpacing(SeparatorSpacingSize.Small))
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId(activityLaunchButtonId(ASCENSION_VIEW_ID)).setLabel('Jouer à Ascension').setEmoji('🧗').setStyle(ButtonStyle.Primary),
      ),
    );
}
