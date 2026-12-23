import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ContainerBuilder, TextDisplayBuilder } from 'discord.js';
import { FakePanelMessages, fakeLivePanel, panelText } from './testing/fake-panel-messages';

const text = (content: string) => new ContainerBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent(content));

test('message supprimé (10008) : recréé une seule fois sans mention, rafale fusionnée, rendu final jamais écrasé', async () => {
  const messages = new FakePanelMessages();
  const recreated: string[] = [];
  const panel = fakeLivePanel(messages, 'deleted-msg', recreated);

  await panel.refresh(async () => text('v1'));
  assert.deepEqual(recreated, ['msg-1']);
  assert.deepEqual(messages.posts[0].options, { allowedMentions: { parse: [] } });

  const burst = ['v2', 'v3', 'v4', 'v5'].map((v) => panel.refresh(async () => text(v)));
  await Promise.all(burst);
  assert.deepEqual(messages.edits.map((e) => e.messageId), ['msg-1', 'msg-1']);

  const final = panel.finish(async () => text('final'));
  const late = panel.refresh(async () => text('late'));
  await Promise.all([final, late]);
  assert.equal(messages.posts.length, 1);
  assert.match(panelText(messages.edits.at(-1)!.panel), /final/);
});
