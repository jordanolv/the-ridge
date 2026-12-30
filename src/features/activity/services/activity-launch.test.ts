import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ButtonInteraction, DiscordAPIError, MessageFlags, PermissionFlagsBits, PermissionsBitField } from 'discord.js';
import type { ActivityViewDefinition } from '../activity-views';
import { activityViews } from '../activity-view-catalog';
import { handleActivityLaunchButton, LAUNCH_MESSAGES, type ActivityLaunchDeps } from './activity-launch';
import { LaunchIntentStore } from './launch-intents';

const VIEWS: ActivityViewDefinition[] = [
  { id: 'home', label: 'Accueil', emoji: '🏕️', order: 0 },
  { id: 'packs', label: 'Packs', emoji: '📦', order: 10 },
  { id: 'stats', label: 'Stats', emoji: '📊', order: 30 },
];
const SALON = { guildId: 'g1', channelId: 'c1' };
const ALL = new PermissionsBitField(PermissionFlagsBits.UseEmbeddedActivities | PermissionFlagsBits.ViewChannel);

interface Clic {
  userId?: string;
  customId: string;
  permissions?: PermissionsBitField;
  inGuild?: boolean;
  launchError?: unknown;
}

function click({ userId = 'alice', customId, permissions = ALL, inGuild = true, launchError }: Clic) {
  const events: string[] = [];
  const replies: { content: string; flags: number }[] = [];
  const interaction = {
    customId,
    user: { id: userId },
    guildId: SALON.guildId,
    channelId: SALON.channelId,
    memberPermissions: permissions,
    inGuild: () => inGuild,
    async launchActivity() {
      events.push('launchActivity');
      if (launchError) throw launchError;
    },
    async reply(payload: { content: string; flags: number }) {
      events.push('reply');
      replies.push(payload);
    },
  } as unknown as ButtonInteraction;
  return { interaction, events, replies };
}

function harness(openActivities: string[] = [], views: () => readonly ActivityViewDefinition[] = () => VIEWS) {
  const intents = new LaunchIntentStore();
  const failures: unknown[] = [];
  const notified: string[] = [];
  const deps: ActivityLaunchDeps = {
    views,
    intents,
    notifyOpenActivity: userId => {
      notified.push(userId);
      return openActivities.includes(userId);
    },
    reportFailure: error => failures.push(error),
  };
  return { deps, intents, failures, notified };
}

const discordError = (code: number) =>
  new DiscordAPIError({ code, message: 'refus' }, code, 400, 'POST', '/interactions', { body: undefined, files: undefined });

test('un clic enregistre la vue de ce membre puis lance l’Activity, sans autre réponse', async () => {
  const h = harness();
  const c = click({ customId: 'activity:open:packs' });
  await handleActivityLaunchButton(c.interaction, h.deps);

  assert.deepEqual(c.events, ['launchActivity']);
  assert.deepEqual(h.intents.consume('alice', SALON), { view: 'packs', params: {} });
});

test('les boutons publiés avant Peak Hunters ouvrent son sous-onglet, album du membre compris', async () => {
  const cases = [
    ['activity:open:packs', { section: 'packs' }],
    ['activity:open:expeditions', { section: 'expeditions' }],
    ['activity:open:collection', { section: 'collection' }],
    ['activity:open:collection?user=123456789012345678', { section: 'collection', user: '123456789012345678' }],
    ['activity:open:peak-hunters?section=expeditions', { section: 'expeditions' }],
  ] as const;
  for (const [customId, params] of cases) {
    const h = harness([], activityViews);
    const c = click({ customId });
    await handleActivityLaunchButton(c.interaction, h.deps);
    assert.deepEqual(c.events, ['launchActivity'], customId);
    assert.deepEqual(h.intents.consume('alice', SALON), { view: 'peak-hunters', params }, customId);
  }
});

test('Expédition déjà ouverte : le message privé nomme l’onglet regroupé', async () => {
  const h = harness(['alice'], activityViews);
  const c = click({ customId: 'activity:open:collection', launchError: discordError(50234) });
  await handleActivityLaunchButton(c.interaction, h.deps);
  assert.equal(c.replies[0]?.content, LAUNCH_MESSAGES.alreadyOpen('Expédition'));
});

test('deux membres, deux boutons, même salon : chacun retrouve sa vue', async () => {
  const h = harness();
  await Promise.all([
    handleActivityLaunchButton(click({ userId: 'alice', customId: 'activity:open:packs' }).interaction, h.deps),
    handleActivityLaunchButton(click({ userId: 'bob', customId: 'activity:open:stats' }).interaction, h.deps),
  ]);
  assert.deepEqual(h.intents.consume('bob', SALON), { view: 'stats', params: {} });
  assert.deepEqual(h.intents.consume('alice', SALON), { view: 'packs', params: {} });
});

test('le bouton « Upload photo » de /annonce-photos ouvre Mon profil sur Mes photos pour le membre qui clique, pas pour l’auteur', async () => {
  const h = harness([], activityViews);
  await handleActivityLaunchButton(click({ userId: 'bob', customId: 'activity:open:photos' }).interaction, h.deps);
  assert.equal(h.intents.consume('owner', SALON), null);
  assert.deepEqual(h.intents.consume('bob', SALON), { view: 'me', params: { section: 'photos' } });
});

test('sans la permission de lancer une activité : message privé, rien d’enregistré', async () => {
  const h = harness();
  const c = click({ customId: 'activity:open:packs', permissions: new PermissionsBitField(PermissionFlagsBits.ViewChannel) });
  await handleActivityLaunchButton(c.interaction, h.deps);

  assert.deepEqual(c.events, ['reply']);
  assert.deepEqual(c.replies, [{ content: LAUNCH_MESSAGES.missingPermission, flags: MessageFlags.Ephemeral }]);
  assert.equal(h.intents.consume('alice', SALON), null);
});

test('bouton d’une vue retirée ou hors serveur : message privé', async () => {
  const outdated = click({ customId: 'activity:open:disparue' });
  await handleActivityLaunchButton(outdated.interaction, harness().deps);
  assert.equal(outdated.replies[0].content, LAUNCH_MESSAGES.outdated);

  const dm = click({ customId: 'activity:open:packs', inGuild: false });
  await handleActivityLaunchButton(dm.interaction, harness().deps);
  assert.equal(dm.replies[0].content, LAUNCH_MESSAGES.guildOnly);
});

test('Discord refuse le lancement : intention retirée, explication privée avec le code', async () => {
  const h = harness();
  const error = discordError(50013);
  const c = click({ customId: 'activity:open:packs', launchError: error });
  await handleActivityLaunchButton(c.interaction, h.deps);

  assert.deepEqual(c.events, ['launchActivity', 'reply']);
  assert.equal(c.replies[0].content, LAUNCH_MESSAGES.failed(' (code 50013)'));
  assert.equal(c.replies[0].flags, MessageFlags.Ephemeral);
  assert.deepEqual(h.failures, [error]);
  assert.equal(h.intents.consume('alice', SALON), null);
});

test('Activity déjà ouverte par ce membre dans ce salon : elle change de page, l’intention reste pour elle', async () => {
  const h = harness(['alice']);
  const c = click({ customId: 'activity:open:stats', launchError: discordError(40000) });
  await handleActivityLaunchButton(c.interaction, h.deps);

  assert.deepEqual(h.notified, ['alice']);
  assert.equal(c.replies[0].content, LAUNCH_MESSAGES.alreadyOpen('Stats'));
  assert.deepEqual(h.failures, []);
  assert.deepEqual(h.intents.consume('alice', SALON), { view: 'stats', params: {} });
});
