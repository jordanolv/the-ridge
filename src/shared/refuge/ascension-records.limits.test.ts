import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COURSES } from '../../features/ascension/game/courses';
import { REFUGE_SECTIONS } from '../../features/refuge/refuge-panel.catalog';
import { ASCENSION_RECORDS_TOP_SIZE, type AscensionCourseRecords } from '../../features/refuge/refuge-records.types';
import { REFUGE_ACTION_KEYS, REFUGE_ACTIVITY_BUTTON_KEYS } from '../../features/refuge/refuge.types';
import { defaultRefugeSettings } from '../../features/refuge/services/refuge-config.rules';
import { refugePanel } from '../../features/refuge/services/refuge-panel.view';
import { ascensionRecordsPanel } from '../../features/refuge/services/refuge-records.view';

const MAX_MESSAGE_COMPONENTS = 40;
const MAX_MESSAGE_TEXT = 4000;
const DISCORD_DISPLAY_NAME_MAX = 32;

type Node = { type: number; content?: string; components?: Node[]; accessory?: Node };

const countComponents = (node: Node): number => 1 + (node.accessory ? countComponents(node.accessory) : 0) + (node.components ?? []).reduce((sum, child) => sum + countComponents(child), 0);
const textLength = (node: Node): number => (node.content?.length ?? 0) + (node.components ?? []).reduce((sum, child) => sum + textLength(child), 0);

function fullestPanel() {
  const settings = defaultRefugeSettings();
  settings.sections = settings.sections.map(section => ({ ...section, enabled: true }));
  for (const key of REFUGE_ACTION_KEYS) settings.actions[key].enabled = true;
  for (const key of REFUGE_ACTIVITY_BUTTON_KEYS) settings.activityButtons[key] = true;
  const now = new Date('2026-12-28T08:00:00Z');
  const program = Array.from({ length: 9 }, (_, i) => ({ emoji: '🎉', title: 'S'.repeat(100), detail: null, startsAt: new Date(now.getTime() + (i + 1) * 3_600_000), live: false }));
  return refugePanel(settings, REFUGE_SECTIONS, { now, bannerName: 'refuge-0123456789.jpg', program }).toJSON();
}

const fullBoard = (courses: { name: string; difficulty: string }[]): AscensionCourseRecords[] =>
  courses.map(course => ({
    name: course.name,
    difficulty: course.difficulty,
    top: Array.from({ length: ASCENSION_RECORDS_TOP_SIZE }, (_, i) => ({
      rank: i + 1,
      displayName: '_*'.repeat(DISCORD_DISPLAY_NAME_MAX / 2),
      characterId: 'iron-man',
      characterName: 'Iron Man',
      time: '29:59.99',
      achievedAt: new Date(),
    })),
  }));

const fictional = (count: number) => Array.from({ length: count }, (_, i) => ({ name: `La Très Longue Voie Fictive n°${i + 1}`, difficulty: 'difficile' }));

for (const extra of [0, 1, 2, 5, 30]) {
  test(`panneau complet + records de ${COURSES.length} voies réelles et ${extra} fictives : sous 40 composants et 4 000 caractères`, () => {
    const message: Node[] = [fullestPanel(), ascensionRecordsPanel(fullBoard([...COURSES, ...fictional(extra)]), () => '<:asc_iron_man:12345678901234567890>').toJSON()] as unknown as Node[];
    const components = message.reduce((sum, container) => sum + countComponents(container), 0);
    const text = message.reduce((sum, container) => sum + textLength(container), 0);
    assert.ok(components <= MAX_MESSAGE_COMPONENTS, `${components} composants`);
    assert.ok(text <= MAX_MESSAGE_TEXT, `${text} caractères`);
  });
}
