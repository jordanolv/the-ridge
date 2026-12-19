import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MessageFlags } from 'discord.js';
import type { RefugeActionKey, RefugeActionRule } from '../refuge.types';
import {
  DISABLED_MESSAGE,
  FAILED_MESSAGE,
  RefugeActionRegistry,
  UNAVAILABLE_MESSAGE,
  UNKNOWN_MESSAGE,
  type RefugeActionContext,
  type RefugeActionInteraction,
  type RefugeActionRegistryDeps,
} from './refuge-action.registry';

class FakeInteraction implements RefugeActionInteraction {
  replied = false;
  deferred = false;
  readonly user = { id: 'u1' };
  readonly answers: { via: string; content: string; flags: number }[] = [];

  constructor(readonly customId: string, readonly guildId: string | null = 'g1') {}

  async reply(options: { content: string; flags: number }) {
    this.replied = true;
    this.answers.push({ via: 'reply', ...options });
  }

  async followUp(options: { content: string; flags: number }) {
    this.answers.push({ via: 'followUp', ...options });
  }
}

const rule = (overrides: Partial<RefugeActionRule> = {}): RefugeActionRule => ({ enabled: true, publicEcho: 'always', cooldownSeconds: 300, ...overrides });

function deps(rules: Partial<Record<RefugeActionKey, RefugeActionRule>> = {}) {
  const errors: unknown[] = [];
  const value: RefugeActionRegistryDeps = {
    rule: async (_guildId, key) => rules[key] ?? rule(),
    onError: async error => void errors.push(error),
  };
  return { value, errors };
}

test('sans handler : réponse éphémère « bientôt disponible »', async () => {
  const interaction = new FakeInteraction('refuge:action:profile');
  assert.equal(await new RefugeActionRegistry().dispatch(interaction, deps().value), 'unavailable');
  assert.deepEqual(interaction.answers, [{ via: 'reply', content: UNAVAILABLE_MESSAGE, flags: MessageFlags.Ephemeral }]);
});

test('un handler enregistré reçoit la clé, le membre et la règle de l’action', async () => {
  const registry = new RefugeActionRegistry<FakeInteraction>();
  const calls: RefugeActionContext[] = [];
  registry.register('daily', async (interaction, context) => {
    calls.push(context);
    await interaction.reply({ content: 'ok', flags: MessageFlags.Ephemeral });
  });
  const interaction = new FakeInteraction('refuge:action:daily');
  const { value } = deps({ daily: rule({ publicEcho: 'milestone_only', cooldownSeconds: 60 }) });
  assert.equal(await registry.dispatch(interaction, value), 'handled');
  assert.deepEqual(calls, [{ key: 'daily', guildId: 'g1', userId: 'u1', rule: rule({ publicEcho: 'milestone_only', cooldownSeconds: 60 }) }]);
  assert.deepEqual(registry.registered(), ['daily']);
  assert.ok(registry.has('daily'));
  assert.ok(!registry.has('profile'));
});

test('enregistrer deux fois la même action est refusé', () => {
  const registry = new RefugeActionRegistry();
  registry.register('profile', async () => {});
  assert.throws(() => registry.register('profile', async () => {}), /déjà enregistrée/);
});

test('action désactivée dans le dashboard : le handler n’est pas appelé', async () => {
  const registry = new RefugeActionRegistry();
  let called = false;
  registry.register('balance', async () => { called = true; });
  const interaction = new FakeInteraction('refuge:action:balance');
  assert.equal(await registry.dispatch(interaction, deps({ balance: rule({ enabled: false }) }).value), 'disabled');
  assert.equal(called, false);
  assert.equal(interaction.answers[0].content, DISABLED_MESSAGE);
});

test('clé inconnue ou hors serveur : réponse éphémère sans crash', async () => {
  const registry = new RefugeActionRegistry();
  const unknown = new FakeInteraction('refuge:action:casino');
  assert.equal(await registry.dispatch(unknown, deps().value), 'unknown');
  assert.equal(unknown.answers[0].content, UNKNOWN_MESSAGE);
  const dm = new FakeInteraction('refuge:action:profile', null);
  assert.equal(await registry.dispatch(dm, deps().value), 'unknown');
});

test('un handler qui plante est journalisé et le membre prévenu, même après un defer', async () => {
  const registry = new RefugeActionRegistry<FakeInteraction>();
  registry.register('leaderboard', async interaction => {
    interaction.deferred = true;
    throw new Error('boom');
  });
  const interaction = new FakeInteraction('refuge:action:leaderboard');
  const { value, errors } = deps();
  assert.equal(await registry.dispatch(interaction, value), 'failed');
  assert.equal((errors[0] as Error).message, 'boom');
  assert.deepEqual(interaction.answers, [{ via: 'followUp', content: FAILED_MESSAGE, flags: MessageFlags.Ephemeral }]);
});
