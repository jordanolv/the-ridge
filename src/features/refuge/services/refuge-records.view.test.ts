import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ComponentType, type APIContainerComponent } from 'discord.js';
import { parseLaunchButtonId } from '../../activity/activity-views';
import { activityViews } from '../../activity/activity-view-catalog';
import type { AscensionCourseRecords } from '../refuge-records.types';
import { ascensionRecordsPanel } from './refuge-records.view';

const SET_AT = new Date('2026-12-20T18:30:00Z');

const COURSES: AscensionCourseRecords[] = [
  {
    name: 'Le Mélèze',
    difficulty: 'facile',
    top: [
      { rank: 1, displayName: 'Alex', characterId: 'aube', characterName: 'Aube', time: '0:45.12', achievedAt: SET_AT },
      { rank: 2, displayName: 'Bob', characterId: 'iron-man', characterName: 'Iron Man', time: '0:47.00', achievedAt: null },
      { rank: 3, displayName: 'Céline', characterId: 'aube', characterName: 'Aube', time: '0:50.33', achievedAt: null },
    ],
  },
  { name: 'Le Ridge', difficulty: 'moyen', top: [{ rank: 1, displayName: 'Dana', characterId: 'aube', characterName: 'Aube', time: '1:23.45', achievedAt: SET_AT }] },
  { name: 'La Dent du Givre', difficulty: 'difficile', top: [] },
];

const EMPTY: AscensionCourseRecords[] = COURSES.map(course => ({ ...course, top: [] }));

function texts(container: APIContainerComponent): string[] {
  return container.components.flatMap(component => (component.type === ComponentType.TextDisplay ? [component.content] : []));
}

function buttons(container: APIContainerComponent) {
  return container.components.flatMap(component => (component.type === ComponentType.ActionRow ? component.components : []));
}

test('records : toutes les voies dans un seul bloc de texte, 👑 pour le record absolu daté, 🥈 🥉 pour le podium', () => {
  const [header, board] = texts(ascensionRecordsPanel(COURSES).toJSON());
  const [meleze, ridge, dent] = board.split('\n\n');
  assert.match(header, /^## 🧗 Records Ascension/);
  assert.equal(
    meleze,
    [
      '**⛰️ Le Mélèze** · facile',
      `👑 **Alex** · Aube — \`0:45.12\` · <t:${SET_AT.getTime() / 1000}:R>`,
      '🥈 **Bob** · Iron Man — `0:47.00`',
      '🥉 **Céline** · Aube — `0:50.33`',
    ].join('\n'),
  );
  assert.match(ridge, /^\*\*⛰️ Le Ridge\*\* · moyen\n👑 \*\*Dana\*\* · Aube — `1:23\.45`/);
  assert.equal(dent, '**⛰️ La Dent du Givre** · difficile\n-# Aucun chrono pour l’instant : la voie est libre.');
});

test('records : des ex aequo partagent la même médaille', () => {
  const tied: AscensionCourseRecords = {
    name: 'Le Ridge',
    difficulty: 'moyen',
    top: [
      { rank: 1, displayName: 'A', characterId: 'aube', characterName: 'Aube', time: '1:00.00', achievedAt: SET_AT },
      { rank: 1, displayName: 'B', characterId: 'iron-man', characterName: 'Iron Man', time: '1:00.00', achievedAt: SET_AT },
      { rank: 3, displayName: 'C', characterId: 'aube', characterName: 'Aube', time: '1:02.00', achievedAt: null },
    ],
  };
  const lines = texts(ascensionRecordsPanel([tied]).toJSON())[1].split('\n').slice(1);
  assert.deepEqual(lines.map(line => line.split(' ')[0]), ['👑', '👑', '🥉']);
});

test('records : le pseudo ne casse pas la mise en forme et ne mentionne personne', () => {
  const course: AscensionCourseRecords = { name: 'Le Ridge', difficulty: 'moyen', top: [{ rank: 2, displayName: '**@everyone**_', characterId: 'aube', characterName: 'Aube', time: '1:00.00', achievedAt: null }] };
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

test('records : au-delà de 4 voies, celles qui ont des chronos passent d’abord, le reste est résumé', () => {
  const course = (name: string, withRecord: boolean): AscensionCourseRecords => ({
    name,
    difficulty: 'moyen',
    top: withRecord ? [{ rank: 1, displayName: 'A', characterId: 'aube', characterName: 'Aube', time: '1:00.00', achievedAt: null }] : [],
  });
  const many = [course('V1', false), course('V2', true), course('V3', false), course('V4', true), course('V5', false), course('V6', true), course('V7', false)];
  const json = ascensionRecordsPanel(many).toJSON();
  const board = texts(json)[1];
  assert.deepEqual([...board.matchAll(/⛰️ (V\d)/g)].map(match => match[1]), ['V1', 'V2', 'V4', 'V6']);
  assert.match(board, /\+ 3 autres voies à découvrir dans Ascension\.$/);
  assert.equal(texts(json).length, 2);
});

test('bustes avant le rang et repli texte si l’émoji manque', () => {
  const [, board] = texts(ascensionRecordsPanel(COURSES, id => id === 'iron-man' ? '<:asc_iron_man:123>' : undefined).toJSON());
  assert.ok(board.includes('\n<:asc_iron_man:123> 🥈 **Bob**'));
  assert.ok(board.includes('\n👑 **Alex**'));
});
