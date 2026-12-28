import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ContainerBuilder, type InteractionEditReplyOptions } from 'discord.js';
import { DISABLED_MESSAGE, FAILED_MESSAGE, UNKNOWN_MESSAGE } from '../services/refuge-action.registry';
import { ROLES_GUILD } from '../testing/refuge-roles-fakes';
import { rolesPageId, rolesPickId, type RolesPick } from './refuge-roles-id';
import { NOT_YOUR_MENU_MESSAGE, refugeRolesInteractionHandler, type RolesInteraction, type RolesInteractionDeps } from './refuge-roles.interaction';
import { FIRST_PAGES } from './refuge-roles.rules';
import type { RolesOutcome } from './refuge-roles.service';

const USER = '300000000000000001';
const PICK: RolesPick = { category: 'notifications', pages: FIRST_PAGES, fingerprint: 'abc' };

class FakeInteraction implements RolesInteraction {
  replied = false;
  deferred = false;
  readonly calls: string[] = [];
  readonly edits: InteractionEditReplyOptions[] = [];
  readonly user = { id: USER };

  constructor(
    readonly customId: string,
    readonly values: readonly string[] | null = null,
    readonly ownerId: string | null = USER,
    readonly guildId: string | null = ROLES_GUILD,
  ) {}

  async reply({ content }: { content: string }) {
    this.replied = true;
    this.calls.push(`reply:${content}`);
  }
  async followUp({ content }: { content: string }) {
    this.calls.push(`followUp:${content}`);
  }
  async deferUpdate() {
    this.deferred = true;
    this.calls.push('deferUpdate');
  }
  async editReply(options: InteractionEditReplyOptions) {
    this.calls.push('edit');
    this.edits.push(options);
  }
}

function deps(outcome: RolesOutcome | Error = { status: 'ok', card: new ContainerBuilder(), failures: [] }, enabled = true) {
  const seen: string[] = [];
  const logs: string[] = [];
  const respond = async () => {
    if (outcome instanceof Error) throw outcome;
    return outcome;
  };
  const value: RolesInteractionDeps = {
    service: {
      menu: async (guildId, userId, pages) => (seen.push(`menu:${guildId}:${userId}:${JSON.stringify(pages)}`), respond()),
      apply: async (guildId, userId, pick, selected) => (seen.push(`apply:${guildId}:${userId}:${pick.category}:${selected.join(',')}`), respond()),
    },
    enabled: async () => enabled,
    warn: async message => void logs.push(`warn:${message}`),
    error: async message => void logs.push(`error:${message}`),
  };
  return { value, seen, logs };
}

test('un choix est appliqué au seul membre qui clique, puis le menu est réédité en place', async () => {
  const { value, seen } = deps();
  const interaction = new FakeInteraction(rolesPickId(PICK), ['r1']);
  await refugeRolesInteractionHandler(value)(interaction);
  assert.deepEqual(seen, [`apply:${ROLES_GUILD}:${USER}:notifications:r1`]);
  assert.deepEqual(interaction.calls, ['deferUpdate', 'edit']);
});

test('changer de page relit le menu sans rien modifier', async () => {
  const { value, seen } = deps();
  const pages = { ...FIRST_PAGES, gaming: 1 };
  await refugeRolesInteractionHandler(value)(new FakeInteraction(rolesPageId(pages, 'gaming-next')));
  assert.deepEqual(seen, [`menu:${ROLES_GUILD}:${USER}:${JSON.stringify(pages)}`]);
});

test('menu d’un autre membre, action coupée, identifiant inconnu ou hors serveur : refus éphémère sans appel', async () => {
  const cases: [FakeInteraction, string, boolean][] = [
    [new FakeInteraction(rolesPickId(PICK), ['r1'], '300000000000000009'), NOT_YOUR_MENU_MESSAGE, true],
    [new FakeInteraction(rolesPickId(PICK), ['r1']), DISABLED_MESSAGE, false],
    [new FakeInteraction('refuge:roles:pick:admins:0.0.0:abc', ['r1']), UNKNOWN_MESSAGE, true],
    [new FakeInteraction(rolesPickId(PICK), null), UNKNOWN_MESSAGE, true],
    [new FakeInteraction(rolesPickId(PICK), ['r1'], USER, null), UNKNOWN_MESSAGE, true],
  ];
  for (const [interaction, message, enabled] of cases) {
    const { value, seen } = deps(undefined, enabled);
    await refugeRolesInteractionHandler(value)(interaction);
    assert.deepEqual(interaction.calls, [`reply:${message}`], interaction.customId);
    assert.deepEqual(seen, []);
  }
});

test('refus du service : message affiché dans le menu ; échecs Discord journalisés ; erreur inattendue rattrapée', async () => {
  const refused = deps({ status: 'refused', message: 'non' });
  const interaction = new FakeInteraction(rolesPickId(PICK), []);
  await refugeRolesInteractionHandler(refused.value)(interaction);
  assert.ok(JSON.stringify(interaction.edits[0].components).includes('non'));

  const partial = deps({ status: 'ok', card: new ContainerBuilder(), failures: [{ roleId: 'r1', error: new Error('Missing Permissions') }] });
  await refugeRolesInteractionHandler(partial.value)(new FakeInteraction(rolesPickId(PICK), ['r1']));
  assert.equal(partial.logs.length, 1);
  assert.match(partial.logs[0], /^warn:.*<@&r1> \(Missing Permissions\)/);

  const broken = deps(new Error('mongo down'));
  const failing = new FakeInteraction(rolesPickId(PICK), ['r1']);
  await refugeRolesInteractionHandler(broken.value)(failing);
  assert.deepEqual(failing.calls, ['deferUpdate', `followUp:${FAILED_MESSAGE}`]);
  assert.match(broken.logs[0], /^error:.*mongo down/);
});
