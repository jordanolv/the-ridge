import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ContainerBuilder } from 'discord.js';
import type { AscensionCourseRecords } from '../refuge-records.types';
import { defaultRefugeSettings } from './refuge-config.rules';
import { refugePanelRenderer } from './refuge-panel.render';

const BOARD: AscensionCourseRecords[] = [{ name: 'Le Ridge', difficulty: 'moyen', top: [] }];

function fakeSource() {
  const calls: number[] = [];
  return { calls, source: async (limit: number) => (calls.push(limit), BOARD) };
}

test('records activés : le bloc suit le panneau, dans le même message, avec le top 3', async () => {
  const { calls, source } = fakeSource();
  const content = await refugePanelRenderer(source)(defaultRefugeSettings());
  assert.ok(Array.isArray(content) && content.length === 2);
  assert.match(JSON.stringify(content[0].toJSON()), /Le Refuge/);
  assert.match(JSON.stringify(content[1].toJSON()), /Records Ascension/);
  assert.deepEqual(calls, [3]);
});

test('records désactivés : le panneau seul, sans lire les records', async () => {
  const { calls, source } = fakeSource();
  const content = await refugePanelRenderer(source)({ ...defaultRefugeSettings(), ascensionRecordsEnabled: false });
  assert.ok(content instanceof ContainerBuilder);
  assert.deepEqual(calls, []);
});
