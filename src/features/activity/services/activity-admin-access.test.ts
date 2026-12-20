import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PermissionFlagsBits } from 'discord.js';
import { CONFIGURED_ADMIN, fakeActivityClient, GUILD, STRANGER } from '../testing/activity-fakes';
import { isGuildAdmin, parseAdminIds, type AdminAccessDeps } from './activity-admin-access';
import { isActivityAdmin } from './activity-admin-access.runtime';

const OWNER = '123456789012345678';

function deps(members: Record<string, bigint[]>, configured: string[] = []): AdminAccessDeps {
  return {
    configuredAdminIds: () => new Set(configured),
    memberPermissions: async (guildId, userId) => {
      if (guildId !== GUILD || !members[userId]) return null;
      return { has: flag => members[userId].includes(flag) };
    },
  };
}

test('Administrator ou Gérer le serveur font un admin ; un membre sans ces droits n’en est pas un', async () => {
  const access = deps({ ada: [PermissionFlagsBits.Administrator], gerant: [PermissionFlagsBits.ManageGuild], bob: [PermissionFlagsBits.ManageMessages] });
  assert.equal(await isGuildAdmin('ada', GUILD, access), true);
  assert.equal(await isGuildAdmin('gerant', GUILD, access), true);
  assert.equal(await isGuildAdmin('bob', GUILD, access), false);
});

test('hors du serveur, ni la permission ni un identifiant configuré ne suffisent', async () => {
  const access = deps({ ada: [PermissionFlagsBits.Administrator] }, [OWNER]);
  assert.equal(await isGuildAdmin(OWNER, GUILD, access), false);
  assert.equal(await isGuildAdmin('ada', '999999999999999999', access), false);
  assert.equal(await isGuildAdmin('ada', undefined, access), false);
  assert.equal(await isGuildAdmin('', GUILD, access), false);
});

test('un identifiant configuré dispense de la permission Discord, pas d’être membre', async () => {
  assert.equal(await isGuildAdmin(OWNER, GUILD, deps({ [OWNER]: [] }, [OWNER])), true);
});

test('une erreur Discord vaut un refus', async () => {
  const failing: AdminAccessDeps = { configuredAdminIds: () => new Set([OWNER]), memberPermissions: async () => Promise.reject(new Error('503')) };
  assert.equal(await isGuildAdmin(OWNER, GUILD, failing), false);
});

test('les identifiants configurés se lisent séparés par des virgules, le reste est ignoré', () => {
  assert.deepEqual([...parseAdminIds(OWNER, ` ${STRANGER} , pas-un-id,, 42`, undefined)], [OWNER, STRANGER]);
});

test('le runtime lit GUILD_ID, OWNER_DISCORD_ID et ADMIN_USER_IDS', async () => {
  const saved = { GUILD_ID: process.env.GUILD_ID, OWNER_DISCORD_ID: process.env.OWNER_DISCORD_ID, ADMIN_USER_IDS: process.env.ADMIN_USER_IDS };
  Object.assign(process.env, { GUILD_ID: GUILD, OWNER_DISCORD_ID: STRANGER, ADMIN_USER_IDS: CONFIGURED_ADMIN });
  try {
    assert.equal(await isActivityAdmin(fakeActivityClient, 'ada'), true);
    assert.equal(await isActivityAdmin(fakeActivityClient, 'gerant'), true);
    assert.equal(await isActivityAdmin(fakeActivityClient, CONFIGURED_ADMIN), true);
    assert.equal(await isActivityAdmin(fakeActivityClient, 'bob'), false);
    assert.equal(await isActivityAdmin(fakeActivityClient, STRANGER), false);
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
