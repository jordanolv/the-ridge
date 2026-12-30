import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ComponentType, MessageFlags, type ContainerBuilder } from 'discord.js';
import { defaultRefugeSettings } from './refuge-config.rules';
import { DISABLED_MESSAGE, FAILED_MESSAGE, UNKNOWN_MESSAGE } from './refuge-action.registry';
import { refugeUniverseHandler, type UniverseInteraction } from './refuge-universe.interaction';
import type { RefugeSettings } from '../refuge.types';

type Sent = { content?: string; components?: ContainerBuilder[]; flags: number };

function fakeInteraction(values: string[], guildId: string | null = 'g1') {
  const sent: Sent[] = [];
  const interaction: UniverseInteraction = {
    guildId,
    user: { id: 'u1' },
    values,
    replied: false,
    reply: async options => {
      sent.push(options);
      interaction.replied = true;
    },
    followUp: async options => {
      sent.push(options);
    },
  };
  return { interaction, sent };
}

function handler(settings: () => Promise<RefugeSettings> = async () => defaultRefugeSettings()) {
  const errors: string[] = [];
  return { errors, handle: refugeUniverseHandler({ settings, error: async message => void errors.push(message) }) };
}

test('choisir un univers répond en privé par sa carte et ses accès', async () => {
  const { interaction, sent } = fakeInteraction(['arena']);
  await handler().handle(interaction);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].flags, MessageFlags.Ephemeral | MessageFlags.IsComponentsV2);
  const json = sent[0].components![0].toJSON();
  const row = json.components.find(component => component.type === ComponentType.ActionRow);
  assert.ok(row && row.type === ComponentType.ActionRow);
  assert.deepEqual(row.components.map(button => ('custom_id' in button ? button.custom_id : '')), ['activity:open:arena']);
});

test('univers coupé depuis la publication du panneau : réponse claire, rien d’autre', async () => {
  const settings = defaultRefugeSettings();
  settings.sections = settings.sections.map(section => (section.id === 'arena' ? { ...section, enabled: false } : section));
  const { interaction, sent } = fakeInteraction(['arena']);
  await handler(async () => settings).handle(interaction);
  assert.deepEqual(sent, [{ content: DISABLED_MESSAGE, flags: MessageFlags.Ephemeral }]);
});

test('hors serveur ou choix vide : menu inconnu', async () => {
  for (const [values, guildId] of [[['arena'], null], [[], 'g1']] as const) {
    const { interaction, sent } = fakeInteraction([...values], guildId);
    await handler().handle(interaction);
    assert.deepEqual(sent, [{ content: UNKNOWN_MESSAGE, flags: MessageFlags.Ephemeral }]);
  }
});

test('config illisible : échec journalisé, le membre est prévenu', async () => {
  const { interaction, sent } = fakeInteraction(['ascension']);
  const { errors, handle } = handler(async () => {
    throw new Error('Mongo indisponible');
  });
  await handle(interaction);
  assert.deepEqual(sent, [{ content: FAILED_MESSAGE, flags: MessageFlags.Ephemeral }]);
  assert.match(errors[0], /Univers `ascension` .*<@u1> : Mongo indisponible/);
});
