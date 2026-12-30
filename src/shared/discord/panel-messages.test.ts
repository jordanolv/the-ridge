import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ContainerBuilder, type Client } from 'discord.js';
import { discordPanelMessages, toComponents, toFiles } from './panel-messages';

function fakeClient() {
  const sent: Record<string, unknown>[] = [];
  const edited: Record<string, unknown>[] = [];
  const channel = {
    isSendable: () => true,
    isDMBased: () => false,
    send: async (payload: Record<string, unknown>) => (sent.push(payload), { id: 'm1' }),
    messages: { edit: async (_id: string, payload: Record<string, unknown>) => void edited.push(payload), delete: async () => {} },
  };
  const client = { channels: { fetch: async () => channel } } as unknown as Client;
  return { client, sent, edited };
}

const container = () => new ContainerBuilder().addTextDisplayComponents(text => text.setContent('Salut'));

test('panneau avec fichiers : envoyés au post et renvoyés à chaque édition', async () => {
  const { client, sent, edited } = fakeClient();
  const panel = { containers: [container()], files: [{ name: 'banner.png', data: Buffer.from('png') }] };
  const messages = discordPanelMessages(client);
  await messages.post('c1', panel);
  await messages.edit('c1', 'm1', panel);
  for (const payload of [sent[0], edited[0]]) {
    assert.deepEqual(payload.files, [{ attachment: Buffer.from('png'), name: 'banner.png' }]);
    assert.equal((payload.components as unknown[]).length, 1);
  }
});

test('panneau sans fichier : aucune clé files, les pièces jointes existantes ne sont pas touchées', async () => {
  const { client, sent, edited } = fakeClient();
  const messages = discordPanelMessages(client);
  await messages.post('c1', container());
  await messages.edit('c1', 'm1', [container(), container()]);
  assert.equal('files' in sent[0], false);
  assert.equal('files' in edited[0], false);
  assert.equal((edited[0].components as unknown[]).length, 2);
});

test('toComponents et toFiles lisent les trois formes de contenu', () => {
  const one = container();
  assert.deepEqual(toComponents(one), [one]);
  assert.deepEqual(toComponents([one]), [one]);
  assert.deepEqual(toComponents({ containers: [one], files: [] }), [one]);
  assert.deepEqual(toFiles([one]), []);
});
