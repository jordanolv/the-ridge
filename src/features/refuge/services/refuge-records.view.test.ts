import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ComponentType, type APIContainerComponent } from 'discord.js';
import { parseLaunchButtonId } from '../../activity/activity-views';
import { activityViews } from '../../activity/activity-view-catalog';
import { REFUGE_SECTIONS } from '../refuge-panel.catalog';
import type { AscensionCourseRecords } from '../refuge-records.types';
import { REFUGE_ACTION_KEYS, REFUGE_ACTIVITY_BUTTON_KEYS } from '../refuge.types';
import { defaultRefugeSettings, DESCRIPTION_MAX_LENGTH, TITLE_MAX_LENGTH } from './refuge-config.rules';
import { refugePanel } from './refuge-panel.view';
import { ascensionRecordsPanel } from './refuge-records.view';

const MAX_MESSAGE_COMPONENTS = 40;
const MAX_MESSAGE_TEXT = 4000;

const SET_AT = new Date('2026-12-20T18:30:00Z');

const COURSES: AscensionCourseRecords[] = [
  {
    name: 'Le Mélèze',
    difficulty: 'facile',
    top: [
      { rank: 1, displayName: 'Alex', characterName: 'Aube', time: '0:45.12', achievedAt: SET_AT },
      { rank: 2, displayName: 'Bob', characterName: 'Givre', time: '0:47.00', achievedAt: null },
      { rank: 3, displayName: 'Céline', characterName: 'Lichen', time: '0:50.33', achievedAt: null },
    ],
  },
  { name: 'Le Ridge', difficulty: 'moyen', top: [{ rank: 1, displayName: 'Dana', characterName: 'Braise', time: '1:23.45', achievedAt: SET_AT }] },
  { name: 'La Dent du Givre', difficulty: 'difficile', top: [] },
];

const EMPTY: AscensionCourseRecords[] = COURSES.map(course => ({ ...course, top: [] }));

function texts(container: APIContainerComponent): string[] {
  return container.components.flatMap(component => (component.type === ComponentType.TextDisplay ? [component.content] : []));
}

function buttons(container: APIContainerComponent) {
  return container.components.flatMap(component => (component.type === ComponentType.ActionRow ? component.components : []));
}

function countComponents(component: { components?: unknown[]; accessory?: unknown }): number {
  const children = (component.components ?? []) as { components?: unknown[] }[];
  return 1 + (component.accessory ? 1 : 0) + children.reduce((sum, child) => sum + countComponents(child), 0);
}

const textLength = (containers: APIContainerComponent[]) => containers.flatMap(texts).reduce((sum, text) => sum + text.length, 0);

test('records : un bloc par voie, 👑 pour le record absolu daté, 🥈 🥉 pour le podium', () => {
  const [header, meleze, ridge, dent] = texts(ascensionRecordsPanel(COURSES).toJSON());
  assert.match(header, /^## 🧗 Records Ascension/);
  assert.equal(
    meleze,
    [
      '**⛰️ Le Mélèze** · facile',
      `👑 **Alex** · Aube — \`0:45.12\` · <t:${SET_AT.getTime() / 1000}:R>`,
      '🥈 **Bob** · Givre — `0:47.00`',
      '🥉 **Céline** · Lichen — `0:50.33`',
    ].join('\n'),
  );
  assert.match(ridge, /^\*\*⛰️ Le Ridge\*\* · moyen\n👑 \*\*Dana\*\* · Braise — `1:23\.45`/);
  assert.equal(dent, '**⛰️ La Dent du Givre** · difficile\n-# Aucun chrono pour l’instant : la voie est libre.');
});

test('records : des ex aequo partagent la même médaille', () => {
  const tied: AscensionCourseRecords = {
    name: 'Le Ridge',
    difficulty: 'moyen',
    top: [
      { rank: 1, displayName: 'A', characterName: 'Aube', time: '1:00.00', achievedAt: SET_AT },
      { rank: 1, displayName: 'B', characterName: 'Givre', time: '1:00.00', achievedAt: SET_AT },
      { rank: 3, displayName: 'C', characterName: 'Orage', time: '1:02.00', achievedAt: null },
    ],
  };
  const lines = texts(ascensionRecordsPanel([tied]).toJSON())[1].split('\n').slice(1);
  assert.deepEqual(lines.map(line => line.split(' ')[0]), ['👑', '👑', '🥉']);
});

test('records : le pseudo ne casse pas la mise en forme et ne mentionne personne', () => {
  const course: AscensionCourseRecords = { name: 'Le Ridge', difficulty: 'moyen', top: [{ rank: 2, displayName: '**@everyone**_', characterName: 'Aube', time: '1:00.00', achievedAt: null }] };
  const line = texts(ascensionRecordsPanel([course]).toJSON())[1].split('\n')[1];
  assert.equal(line, '🥈 **\\*\\*@\u200beveryone\\*\\*\\_** · Aube — `1:00.00`');
});

test('records : sans aucun chrono, un état vide propre et toujours le bouton', () => {
  const json = ascensionRecordsPanel(EMPTY).toJSON();
  const content = texts(json);
  assert.equal(content.length, 1);
  assert.match(content[0], /^## 🧗 Records Ascension\nAucun record pour l’instant\./);
  assert.equal(buttons(json).length, 1);
});

test('records : le bouton ouvre la vue Ascension de l’Activity', () => {
  const [button] = buttons(ascensionRecordsPanel(COURSES).toJSON());
  assert.ok('custom_id' in button);
  assert.equal(button.custom_id, 'activity:open:ascension');
  assert.deepEqual(parseLaunchButtonId(button.custom_id, activityViews()), { view: 'ascension', params: {} });
});

test('panneau complet + records : sous les limites Components V2 (40 composants, 4 000 caractères)', () => {
  const settings = defaultRefugeSettings();
  settings.title = 'T'.repeat(TITLE_MAX_LENGTH);
  settings.description = 'D'.repeat(DESCRIPTION_MAX_LENGTH);
  settings.sections = settings.sections.map(section => ({ ...section, enabled: true }));
  for (const key of REFUGE_ACTION_KEYS) settings.actions[key].enabled = true;
  for (const key of REFUGE_ACTIVITY_BUTTON_KEYS) settings.activityButtons[key] = true;

  const longName = '_*'.repeat(16);
  const full = COURSES.map(course => ({
    ...course,
    top: [1, 2, 3].map(rank => ({ rank, displayName: longName, characterName: 'Lichen', time: '10:00.00', achievedAt: SET_AT })),
  }));
  const message = [refugePanel(settings, REFUGE_SECTIONS).toJSON(), ascensionRecordsPanel(full).toJSON()];

  assert.ok(message.reduce((sum, container) => sum + countComponents(container), 0) <= MAX_MESSAGE_COMPONENTS);
  assert.ok(textLength(message) <= MAX_MESSAGE_TEXT);
});
