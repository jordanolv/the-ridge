import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PermissionFlagsBits } from 'discord.js';
import {
  BOT_TOP_POSITION,
  EVERYONE_PERMISSIONS,
  OTHER_GUILD,
  ROLES_GUILD,
  candidate,
  guildRole,
  roleId,
  rolesHarness,
  selectsOf,
  textOf,
} from '../testing/refuge-roles-fakes';
import { parseRolesPageId, parseRolesPickId, rolesPageId, rolesPickId, type RolesPick } from './refuge-roles-id';
import { FIRST_PAGES, ROLES_PER_PAGE, buildSelfRoleCatalog, grantsExtraPermissions, pageFingerprint, pageOf, roleEligibility } from './refuge-roles.rules';
import { INVALID_CHOICE_NOTICE, NOT_MEMBER_MESSAGE, NO_CHANGE_NOTICE, STALE_MENU_NOTICE, WRONG_GUILD_MESSAGE, type RolesOutcome } from './refuge-roles.service';
import type { SelfRoleCandidate, SelfRoleCategory, SelfRolePages } from './refuge-roles.types';
import { NO_ROLE_AVAILABLE } from './refuge-roles.view';

const USER = '300000000000000001';

function card(outcome: RolesOutcome) {
  assert.equal(outcome.status, 'ok', outcome.status === 'refused' ? outcome.message : '');
  return outcome.status === 'ok' ? outcome.card : (undefined as never);
}

async function pickFor(harness: ReturnType<typeof rolesHarness>, category: SelfRoleCategory, pages: SelfRolePages = FIRST_PAGES): Promise<RolesPick> {
  const menu = card(await harness.service.menu(ROLES_GUILD, USER, pages));
  const select = selectsOf(menu).map(item => parseRolesPickId(item.custom_id)!).find(pick => pick.category === category);
  assert.ok(select, `pas de menu ${category}`);
  return select;
}

test('un rôle libre-service ne donne rien de plus que @everyone, Administrateur toujours exclu', () => {
  assert.equal(grantsExtraPermissions({ permissions: EVERYONE_PERMISSIONS }, EVERYONE_PERMISSIONS), false);
  assert.equal(grantsExtraPermissions({ permissions: 0n }, EVERYONE_PERMISSIONS), false);
  assert.equal(grantsExtraPermissions({ permissions: PermissionFlagsBits.ManageMessages }, EVERYONE_PERMISSIONS), true);
  const admin = PermissionFlagsBits.Administrator;
  assert.equal(grantsExtraPermissions({ permissions: admin }, admin), true);
});

test('éligibilité : absent, @everyone, géré, protégé, privilégié, hors de portée du bot', () => {
  const [ok, managed, kept, privileged, high, missing] = [roleId(), roleId(), roleId(), roleId(), roleId(), roleId()];
  const { guild } = rolesHarness([], [
    guildRole(ok),
    guildRole(managed, { managed: true }),
    guildRole(kept),
    guildRole(privileged, { permissions: PermissionFlagsBits.KickMembers }),
    guildRole(high, { position: BOT_TOP_POSITION }),
  ]);
  const protectedIds = new Set([kept]);
  assert.equal(roleEligibility(ok, guild, protectedIds), 'ok');
  assert.equal(roleEligibility(ROLES_GUILD, guild, protectedIds), 'everyone');
  assert.equal(roleEligibility(missing, guild, protectedIds), 'missing');
  assert.equal(roleEligibility(managed, guild, protectedIds), 'managed');
  assert.equal(roleEligibility(kept, guild, protectedIds), 'protected');
  assert.equal(roleEligibility(privileged, guild, protectedIds), 'privileged');
  assert.equal(roleEligibility(high, guild, protectedIds), 'unmanageable');
  guild.botCanManageRoles = false;
  assert.equal(roleEligibility(ok, guild, protectedIds), 'unmanageable');
});

test('catalogue : un rôle déclaré deux fois reste dans sa première catégorie, les identifiants invalides sont ignorés', () => {
  const shared = roleId();
  const high = roleId();
  const { guild } = rolesHarness([], [guildRole(shared), guildRole(high, { position: BOT_TOP_POSITION + 3 })]);
  const catalog = buildSelfRoleCatalog(
    [candidate('gaming', shared, 'Valorant'), candidate('notifications', shared, 'Quiz'), candidate('groups', 'pas-un-id'), candidate('groups', high)],
    guild,
    new Set(),
  );
  assert.deepEqual(catalog.roles.notifications.map(role => role.label), ['Quiz']);
  assert.deepEqual(catalog.roles.gaming, []);
  assert.deepEqual(catalog.roles.groups, []);
  assert.equal(catalog.unmanageable, 1);
});

test('identifiants : aller-retour, sous la limite Discord, rejet des formes inconnues', () => {
  const pick: RolesPick = { category: 'gaming', pages: { notifications: 0, gaming: 3, groups: 1 }, fingerprint: 'abcDEF-_0123' };
  const id = rolesPickId(pick);
  assert.ok(id.length <= 100);
  assert.deepEqual(parseRolesPickId(id), pick);
  assert.deepEqual(parseRolesPageId(rolesPageId(pick.pages, 'gaming-next')), { pages: pick.pages });
  for (const bad of ['refuge:roles:pick:admins:0.0.0:abc', 'refuge:roles:pick:gaming:0.0:abc', 'refuge:roles:pick:gaming:0.100.0:abc', 'refuge:roles:pick:gaming:0.0.0:', 'refuge:roles:pick:gaming:0.0.0:a:b', 'refuge:action:roles']) {
    assert.equal(parseRolesPickId(bad), null, bad);
  }
  assert.equal(parseRolesPageId('refuge:roles:page:0.0.0'), null);
});

test('le menu précoche les rôles détenus, une catégorie vide l’annonce sans menu', async () => {
  const [quiz, bingo, valorant] = [roleId(), roleId(), roleId()];
  const harness = rolesHarness([candidate('notifications', quiz, 'Quiz', { emoji: '❓' }), candidate('notifications', bingo, 'Bingo'), candidate('gaming', valorant, 'Valorant')]);
  harness.server.held.add(quiz);
  const menu = card(await harness.service.menu(ROLES_GUILD, USER, FIRST_PAGES));
  const selects = selectsOf(menu);
  assert.equal(selects.length, 2);
  const notifications = selects[0];
  assert.equal(notifications.min_values, 0);
  assert.equal(notifications.max_values, 2);
  assert.deepEqual(notifications.options.map(option => [option.value, Boolean(option.default)]), [[quiz, true], [bingo, false]]);
  assert.equal(notifications.options[0].emoji?.name, '❓');
  assert.ok(textOf(menu).includes(NO_ROLE_AVAILABLE));
  const components = (JSON.stringify(menu.toJSON()).match(/"type":/g) ?? []).length;
  assert.ok(components <= 40, `${components} composants`);
});

test('ajout et retrait : seuls les rôles du menu soumis bougent, les autres rôles du membre restent', async () => {
  const [quiz, bingo, valorant, adminRole] = [roleId(), roleId(), roleId(), roleId()];
  const harness = rolesHarness([candidate('notifications', quiz), candidate('notifications', bingo), candidate('gaming', valorant)]);
  harness.server.held.add(quiz).add(valorant).add(adminRole);

  const pick = await pickFor(harness, 'notifications');
  const outcome = await harness.service.apply(ROLES_GUILD, USER, pick, [bingo]);
  assert.deepEqual(harness.server.calls, [`add:${bingo}`, `remove:${quiz}`]);
  assert.deepEqual([...harness.server.held].sort(), [bingo, valorant, adminRole].sort());
  const text = textOf(card(outcome));
  assert.ok(text.includes(`✅ Ajouté : <@&${bingo}>`));
  assert.ok(text.includes(`➖ Retiré : <@&${quiz}>`));
  assert.deepEqual(selectsOf(card(outcome))[0].options.map(option => Boolean(option.default)), [false, true]);
});

test('sélection vide : retire les rôles du menu, rien d’autre ; rejouée, elle ne change plus rien', async () => {
  const [quiz, bingo, valorant] = [roleId(), roleId(), roleId()];
  const harness = rolesHarness([candidate('notifications', quiz), candidate('notifications', bingo), candidate('gaming', valorant)]);
  harness.server.held.add(quiz).add(bingo).add(valorant);
  const pick = await pickFor(harness, 'notifications');

  await harness.service.apply(ROLES_GUILD, USER, pick, []);
  assert.deepEqual([...harness.server.held], [valorant]);
  const again = await harness.service.apply(ROLES_GUILD, USER, pick, []);
  assert.ok(textOf(card(again)).includes(NO_CHANGE_NOTICE));
  assert.equal(harness.server.calls.length, 2);
});

test('liste stricte côté serveur : un identifiant hors du menu affiché (privilégié, protégé, autre catégorie) bloque tout le choix', async () => {
  const [quiz, valorant, moderator, bought] = [roleId(), roleId(), roleId(), roleId()];
  const harness = rolesHarness(
    [candidate('notifications', quiz), candidate('gaming', valorant), candidate('notifications', moderator), candidate('notifications', bought)],
    [guildRole(quiz), guildRole(valorant), guildRole(moderator, { permissions: PermissionFlagsBits.ModerateMembers }), guildRole(bought)],
  );
  harness.protectedIds.add(bought);
  const pick = await pickFor(harness, 'notifications');

  for (const forged of [moderator, bought, valorant, ROLES_GUILD]) {
    const outcome = await harness.service.apply(ROLES_GUILD, USER, pick, [quiz, forged]);
    assert.ok(textOf(card(outcome)).includes(INVALID_CHOICE_NOTICE), forged);
  }
  assert.deepEqual(harness.server.calls, []);
});

test('liste changée entre l’affichage et le choix : rien n’est appliqué, le menu est rafraîchi', async () => {
  const [quiz, bingo] = [roleId(), roleId()];
  const harness = rolesHarness([candidate('notifications', quiz), candidate('notifications', bingo)]);
  harness.server.held.add(quiz);
  const pick = await pickFor(harness, 'notifications');

  harness.candidates = [candidate('notifications', bingo)];
  const outcome = await harness.service.apply(ROLES_GUILD, USER, pick, [bingo]);
  assert.ok(textOf(card(outcome)).includes(STALE_MENU_NOTICE));
  assert.deepEqual(harness.server.calls, []);
  assert.deepEqual([...harness.server.held], [quiz]);
});

test('pagination : 25 rôles par menu, une page ne touche pas aux rôles des autres pages', async () => {
  const ids = Array.from({ length: ROLES_PER_PAGE + 5 }, () => roleId());
  const harness = rolesHarness(ids.map((id, index) => candidate('gaming', id, `Jeu ${String(index).padStart(2, '0')}`)));
  const first = ids[0];
  const onSecondPage = ids[ROLES_PER_PAGE + 1];
  harness.server.held.add(first);

  const menu = card(await harness.service.menu(ROLES_GUILD, USER, FIRST_PAGES));
  assert.equal(selectsOf(menu)[0].options.length, ROLES_PER_PAGE);
  assert.ok(textOf(menu).includes('page 1 / 2'));

  const pick = await pickFor(harness, 'gaming', { ...FIRST_PAGES, gaming: 1 });
  assert.equal(pick.pages.gaming, 1);
  await harness.service.apply(ROLES_GUILD, USER, pick, [onSecondPage]);
  assert.deepEqual([...harness.server.held].sort(), [first, onSecondPage].sort());

  const clamped = card(await harness.service.menu(ROLES_GUILD, USER, { ...FIRST_PAGES, gaming: 9 }));
  assert.ok(textOf(clamped).includes('page 2 / 2'));
  assert.equal(pageFingerprint(pageOf(buildSelfRoleCatalog(harness.candidates, harness.guild, new Set()).roles.gaming, 1)), pick.fingerprint);
});

test('page demandée hors limites puis liste raccourcie : le choix est refusé plutôt qu’appliqué à une autre page', async () => {
  const ids = Array.from({ length: ROLES_PER_PAGE + 1 }, () => roleId());
  const harness = rolesHarness(ids.map(id => candidate('gaming', id)));
  const pick = await pickFor(harness, 'gaming', { ...FIRST_PAGES, gaming: 1 });
  harness.candidates = harness.candidates.slice(0, ROLES_PER_PAGE);
  const outcome = await harness.service.apply(ROLES_GUILD, USER, pick, []);
  assert.ok(textOf(card(outcome)).includes(STALE_MENU_NOTICE));
  assert.deepEqual(harness.server.calls, []);
});

test('mauvais serveur ou membre introuvable : refus sans rien toucher', async () => {
  const quiz = roleId();
  const harness = rolesHarness([candidate('notifications', quiz)]);
  const pick = await pickFor(harness, 'notifications');
  assert.deepEqual(await harness.service.apply(OTHER_GUILD, USER, pick, [quiz]), { status: 'refused', message: WRONG_GUILD_MESSAGE });
  harness.memberMissing = true;
  assert.deepEqual(await harness.service.apply(ROLES_GUILD, USER, pick, [quiz]), { status: 'refused', message: NOT_MEMBER_MESSAGE });
  assert.deepEqual(harness.server.calls, []);
});

test('un refus Discord sur un rôle n’empêche pas les autres et remonte pour le journal', async () => {
  const [quiz, bingo] = [roleId(), roleId()];
  const harness = rolesHarness([candidate('notifications', quiz), candidate('notifications', bingo)]);
  harness.server.failing.add(quiz);
  const pick = await pickFor(harness, 'notifications');
  const outcome = await harness.service.apply(ROLES_GUILD, USER, pick, [quiz, bingo]);
  assert.equal(outcome.status, 'ok');
  assert.deepEqual([...harness.server.held], [bingo]);
  assert.deepEqual(outcome.status === 'ok' && outcome.failures.map(failure => failure.roleId), [quiz]);
  assert.ok(textOf(card(outcome)).includes(`⚠️ Impossible de modifier <@&${quiz}>`));
  assert.deepEqual(selectsOf(card(outcome))[0].options.map(option => Boolean(option.default)), [false, true]);
});

test('le fil du jeu suit le rôle gaming, comme la réaction 🔔 ; son échec n’annule pas le rôle', async () => {
  const valorant = roleId();
  const events: string[] = [];
  const sideEffect = {
    granted: async (userId: string) => {
      events.push(`join:${userId}`);
      throw new Error('fil archivé');
    },
    revoked: async (userId: string) => void events.push(`leave:${userId}`),
  };
  const harness = rolesHarness([candidate('gaming', valorant, 'Valorant', { sideEffect })]);
  const pick = await pickFor(harness, 'gaming');
  const added = await harness.service.apply(ROLES_GUILD, USER, pick, [valorant]);
  assert.ok(harness.server.held.has(valorant));
  assert.equal(added.status === 'ok' && added.failures.length, 1);
  await harness.service.apply(ROLES_GUILD, USER, pick, []);
  assert.deepEqual(events, [`join:${USER}`, `leave:${USER}`]);
});

test('deux menus validés en même temps : traités l’un après l’autre sur un état relu, aucun ne défait l’autre', async () => {
  const [quiz, valorant, lol] = [roleId(), roleId(), roleId()];
  const candidates: SelfRoleCandidate[] = [candidate('notifications', quiz), candidate('gaming', valorant), candidate('groups', lol)];
  const harness = rolesHarness(candidates);
  harness.server.held.add(lol);
  harness.server.delayMs = 5;
  const [notifications, gaming] = [await pickFor(harness, 'notifications'), await pickFor(harness, 'gaming')];

  await Promise.all([harness.service.apply(ROLES_GUILD, USER, notifications, [quiz]), harness.service.apply(ROLES_GUILD, USER, gaming, [valorant])]);
  assert.equal(harness.server.maxActive, 1);
  assert.deepEqual([...harness.server.held].sort(), [quiz, valorant, lol].sort());
});
