import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Interaction } from 'discord.js';
import listener from './retired-interactions';
import { PEAK_HUNTERS_RETIRED_MESSAGE } from '../services/retired-reply';

function interaction(customId: string, kind: 'button' | 'modal' | 'command' = 'button') {
  const replies: { content: string; flags: number }[] = [];
  const fake = {
    customId,
    deferred: false,
    replied: false,
    isMessageComponent: () => kind === 'button',
    isModalSubmit: () => kind === 'modal',
    reply: async (payload: { content: string; flags: number }) => void replies.push(payload),
    followUp: async (payload: { content: string; flags: number }) => void replies.push(payload),
  };
  return { fake: fake as unknown as Interaction, replies };
}

test('anciens boutons et modales Peak Hunters : réponse privée renvoyant vers Expédition', async () => {
  for (const [customId, kind] of [['mountain:home:packs:123', 'button'], ['give_expe:alice', 'button'], ['give_expe_modal:alice', 'modal']] as const) {
    const { fake, replies } = interaction(customId, kind);
    await listener.execute(null, fake);
    assert.equal(replies.length, 1, customId);
    assert.equal(replies[0].content, PEAK_HUNTERS_RETIRED_MESSAGE);
    assert.equal(replies[0].flags, 64);
  }
});

test('les autres interactions ne reçoivent rien de Peak Hunters', async () => {
  for (const [customId, kind] of [['expedition:launch:sentier', 'button'], ['shop:catalog', 'button'], ['mountain:home', 'command']] as const) {
    const { fake, replies } = interaction(customId, kind);
    await listener.execute(null, fake);
    assert.equal(replies.length, 0, customId);
  }
});
