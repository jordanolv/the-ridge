import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ComponentType } from 'discord.js';
import { toComponents, toFiles } from '../../../shared/discord/panel-messages';
import type { AscensionCourseRecords } from '../refuge-records.types';
import type { RefugeProgramItem } from '../refuge-scene.types';
import { defaultRefugeSettings } from './refuge-config.rules';
import { refugePanelRenderer, type RefugePanelBlock, type RefugePanelSources } from './refuge-panel.render';

const BOARD: AscensionCourseRecords[] = [{ name: 'Le Ridge', difficulty: 'moyen', top: [] }];
const NOW = new Date('2026-12-28T10:00:00Z');
const QUIZ: RefugeProgramItem = { emoji: '❓', title: 'Quiz du jour', detail: 'réponses à 22h', startsAt: new Date('2026-12-28T12:00:00Z'), live: false };
const BANNER = { name: 'refuge-chalet-abc.png', data: Buffer.from('png') };
const SETTINGS = { ...defaultRefugeSettings(), panelChannelId: 'c1' };

function sources(overrides: Partial<RefugePanelSources> = {}) {
  const calls = { records: [] as number[], program: [] as string[], campfire: [] as string[] };
  const errors: { block: RefugePanelBlock; error: unknown }[] = [];
  const all: RefugePanelSources = {
    records: async limit => (calls.records.push(limit), BOARD),
    program: async guildId => (calls.program.push(guildId), [QUIZ]),
    campfire: guildId => (calls.campfire.push(guildId), { channels: [{ id: '42', humans: 3 }] }),
    banner: async () => BANNER,
    canAttachFiles: () => true,
    onError: (block, error) => void errors.push({ block, error }),
    now: () => NOW,
    ...overrides,
  };
  return { calls, errors, all };
}

const text = (content: Awaited<ReturnType<ReturnType<typeof refugePanelRenderer>>>) => JSON.stringify(toComponents(content).map(container => container.toJSON()));

test('panneau complet : bannière jointe, Topo et Veillée du serveur demandé, records dans le même message', async () => {
  const { calls, errors, all } = sources();
  const content = await refugePanelRenderer(all)(SETTINGS, 'g1');
  const [panel, records] = toComponents(content);
  assert.deepEqual(toFiles(content), [BANNER]);
  assert.equal(panel.toJSON().components[0].type, ComponentType.MediaGallery);
  assert.match(JSON.stringify(panel.toJSON()), /attachment:\/\/refuge-chalet-abc\.png/);
  assert.match(text(content), /Topo du jour/);
  assert.match(text(content), /Quiz du jour/);
  assert.match(text(content), /<#42> · 3 membres/);
  assert.match(JSON.stringify(records.toJSON()), /Records Ascension/);
  assert.deepEqual(calls, { records: [3], program: ['g1'], campfire: ['g1'] });
  assert.deepEqual(errors, []);
});

test('records désactivés : pas de lecture des records, le reste du panneau sort', async () => {
  const { calls, all } = sources();
  const content = await refugePanelRenderer(all)({ ...defaultRefugeSettings(), ascensionRecordsEnabled: false }, 'g1');
  assert.equal(toComponents(content).length, 1);
  assert.deepEqual(calls.records, []);
  assert.match(text(content), /Veillée/);
});

test('chaque bloc illisible est retiré seul, l’erreur est remontée, les boutons restent', async () => {
  const boom = (message: string) => () => {
    throw new Error(message);
  };
  const { errors, all } = sources({
    records: async () => boom('mongo')(),
    program: async () => boom('arcade')(),
    campfire: boom('cache'),
    banner: async () => null,
  });
  const content = await refugePanelRenderer(all)(defaultRefugeSettings(), 'g1');
  assert.deepEqual(toFiles(content), []);
  assert.equal(toComponents(content).length, 1);
  assert.doesNotMatch(text(content), /Topo du jour|Veillée|attachment:/);
  assert.match(text(content), /refuge:action:profile/);
  assert.deepEqual(
    errors.map(({ block, error }) => `${block}:${(error as Error).message}`).sort(),
    ['campfire:cache', 'program:arcade', 'records:mongo'],
  );
});

test('serveur absent du cache : pas de Veillée plutôt qu’un feu vide trompeur', async () => {
  const { all } = sources({ campfire: () => null });
  const content = await refugePanelRenderer(all)(defaultRefugeSettings(), 'g1');
  assert.doesNotMatch(text(content), /Veillée/);
  assert.match(text(content), /Topo du jour/);
});

test('sans permission de joindre un fichier dans le salon du panneau : pas de bannière, le reste sort', async () => {
  const asked: string[] = [];
  const { all } = sources({ canAttachFiles: (guildId, channelId) => (asked.push(`${guildId}/${channelId}`), false) });
  const content = await refugePanelRenderer(all)(SETTINGS, 'g1');
  assert.deepEqual(toFiles(content), []);
  assert.doesNotMatch(text(content), /attachment:/);
  assert.match(text(content), /Topo du jour/);
  assert.deepEqual(asked, ['g1/c1']);
});
