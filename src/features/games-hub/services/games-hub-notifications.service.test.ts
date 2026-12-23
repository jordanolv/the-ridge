import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ButtonStyle, ComponentType, type APIButtonComponentWithCustomId, type ContainerBuilder } from 'discord.js';
import { textsOf } from '../testing/games-hub-fakes';
import { notificationToggleId, parseNotificationToggleId } from '../games-hub-ids';
import type { NotificationRoles } from '../games-hub.types';
import { notificationsCard, toggleNotification, type NotificationMember } from './games-hub-notifications.service';

const ROLES: NotificationRoles = { quiz: 'r-quiz', bingo: 'r-bingo', justePrix: 'r-prix', avalanche: 'r-ava', enigme: 'r-enigme' };

class FakeMember implements NotificationMember {
  readonly calls: string[] = [];
  failWith: Error | null = null;

  constructor(
    readonly held: Set<string>,
    readonly guildRoles = new Set(Object.values(ROLES).filter((id): id is string => Boolean(id))),
  ) {}

  roleExists = (roleId: string) => this.guildRoles.has(roleId);
  hasRole = (roleId: string) => this.held.has(roleId);
  async addRole(roleId: string) {
    this.calls.push(`add:${roleId}`);
    if (this.failWith) throw this.failWith;
    this.held.add(roleId);
  }
  async removeRole(roleId: string) {
    this.calls.push(`remove:${roleId}`);
    if (this.failWith) throw this.failWith;
    this.held.delete(roleId);
  }
}

function stylesOf(card: ContainerBuilder): Record<string, { style: ButtonStyle; disabled: boolean }> {
  const styles: Record<string, { style: ButtonStyle; disabled: boolean }> = {};
  for (const component of card.toJSON().components) {
    if (component.type !== ComponentType.ActionRow) continue;
    for (const button of component.components as APIButtonComponentWithCustomId[]) {
      const toggle = parseNotificationToggleId(button.custom_id)!;
      styles[`${toggle.game}:${toggle.enabled ? 'oui' : 'non'}`] = { style: button.style, disabled: Boolean(button.disabled) };
    }
  }
  return styles;
}

test('Oui en vert pour un rôle détenu, Non en rouge sinon, une ligne de boutons par jeu sous la limite Discord', () => {
  const card = notificationsCard(ROLES, new FakeMember(new Set(['r-quiz', 'r-enigme'])));
  const styles = stylesOf(card);
  assert.deepEqual(styles['quiz:oui'], { style: ButtonStyle.Success, disabled: false });
  assert.deepEqual(styles['quiz:non'], { style: ButtonStyle.Secondary, disabled: false });
  assert.deepEqual(styles['bingo:oui'], { style: ButtonStyle.Secondary, disabled: false });
  assert.deepEqual(styles['bingo:non'], { style: ButtonStyle.Danger, disabled: false });
  assert.equal(styles['enigme:oui'].style, ButtonStyle.Success);
  assert.equal(Object.keys(styles).length, 10);

  const json = JSON.stringify(card.toJSON());
  const componentCount = (json.match(/"type":/g) ?? []).length;
  assert.ok(componentCount <= 40, `${componentCount} composants`);
  assert.ok(notificationToggleId({ game: 'justePrix', enabled: false }).length <= 100);
});

test('Oui ajoute le rôle, Non le retire, et la carte rendue suit le nouvel état sans appel inutile', async () => {
  const member = new FakeMember(new Set(['r-bingo']));

  const added = await toggleNotification({ game: 'quiz', enabled: true }, ROLES, member);
  assert.equal(added.error, null);
  assert.equal(stylesOf(added.card)['quiz:oui'].style, ButtonStyle.Success);
  assert.match(textsOf(added.card), /Tu seras pingé pour ❓ Quiz du jour/);

  const removed = await toggleNotification({ game: 'bingo', enabled: false }, ROLES, member);
  assert.equal(stylesOf(removed.card)['bingo:non'].style, ButtonStyle.Danger);

  await toggleNotification({ game: 'bingo', enabled: false }, ROLES, member);
  assert.deepEqual(member.calls, ['add:r-quiz', 'remove:r-bingo']);
});

test('rôle absent ou refusé par Discord : boutons désactivés ou état inchangé, avec un message clair', async () => {
  const roles: NotificationRoles = { ...ROLES, avalanche: null, enigme: 'r-supprime' };
  const member = new FakeMember(new Set());

  const unconfigured = await toggleNotification({ game: 'avalanche', enabled: true }, roles, member);
  assert.equal(unconfigured.error, null);
  assert.deepEqual(member.calls, []);
  const styles = stylesOf(unconfigured.card);
  assert.ok(styles['avalanche:oui'].disabled && styles['enigme:non'].disabled);
  assert.match(textsOf(unconfigured.card), /rôle de notification 🏔️ L'Avalanche n’est pas configuré/);

  member.failWith = Object.assign(new Error('Missing Permissions'), { code: 50013 });
  const refused = await toggleNotification({ game: 'quiz', enabled: true }, roles, member);
  assert.equal(refused.error?.message, 'Missing Permissions');
  assert.equal(stylesOf(refused.card)['quiz:non'].style, ButtonStyle.Danger);
  assert.match(textsOf(refused.card), /le bot n’a pas les droits nécessaires/);
});
