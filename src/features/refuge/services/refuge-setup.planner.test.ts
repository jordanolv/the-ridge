import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOT_ID, channel, GUILD_ID, guildSnapshot, readOnlyOverwrites, refugeConfig } from '../testing/refuge-setup-fakes';
import {
  ACTIVITY_CHANNEL_NAME,
  isPlanned,
  missingBotPermissions,
  normalizeChannelName,
  parseSetupArgs,
  planDiscordRefugeSetup,
  REFUGE_CHANNEL_NAME,
  selectSetupGuild,
  WELCOME_CATEGORY_NAME,
  type ConfigDecision,
  type RefugeSetupInputs,
  type RefugeSetupPlan,
  type SetupConfigField,
} from './refuge-setup.planner';

const NO_FLAGS = { renameActivity: false, forceConfig: false };

function plan(inputs: Partial<RefugeSetupInputs> = {}): RefugeSetupPlan {
  const result = planDiscordRefugeSetup({ guild: guildSnapshot(), config: refugeConfig(), configuredChannels: {}, options: NO_FLAGS, ...inputs });
  assert.equal(result.ok, true, result.ok === false ? result.errors.join() : '');
  return (result as { ok: true; plan: RefugeSetupPlan }).plan;
}

const decision = (result: RefugeSetupPlan, field: SetupConfigField): ConfigDecision => result.config.find(entry => entry.field === field)!;
const nextId = (entry: ConfigDecision) => (entry.next && !isPlanned(entry.next) ? entry.next.id : null);

test('parseSetupArgs : simulation par défaut', () => {
  assert.deepEqual(parseSetupArgs([]), { kind: 'run', options: { guildId: null, apply: false, renameActivity: false, forceConfig: false } });
});

test('parseSetupArgs : toutes les options', () => {
  assert.deepEqual(parseSetupArgs(['--guild', GUILD_ID, '--apply', '--rename-activity', '--force-config']), {
    kind: 'run',
    options: { guildId: GUILD_ID, apply: true, renameActivity: true, forceConfig: true },
  });
  assert.equal(parseSetupArgs([`--guild=${GUILD_ID}`]).kind, 'run');
});

test('parseSetupArgs : aide, option inconnue, guilde invalide, modes incompatibles', () => {
  assert.deepEqual(parseSetupArgs(['--help']), { kind: 'help' });
  assert.equal(parseSetupArgs(['--nope']).kind, 'error');
  assert.equal(parseSetupArgs(['--guild']).kind, 'error');
  assert.equal(parseSetupArgs(['--guild', 'abc']).kind, 'error');
  assert.equal(parseSetupArgs(['--apply', '--dry-run']).kind, 'error');
});

const GUILDS = [
  { id: '100000000000000001', name: 'Dev' },
  { id: '100000000000000009', name: 'Prod' },
];

test('selectSetupGuild : un seul serveur sans précision', () => {
  const selection = selectSetupGuild([GUILDS[0]], { requestedGuildId: null, envGuildId: null, apply: true });
  assert.deepEqual(selection, { ok: true, guild: GUILDS[0] });
});

test('selectSetupGuild : plusieurs serveurs sans --guild en application → refus avec la liste', () => {
  const selection = selectSetupGuild(GUILDS, { requestedGuildId: null, envGuildId: GUILDS[1].id, apply: true });
  assert.equal(selection.ok, false);
  const error = (selection as { error: string }).error;
  assert.match(error, /--guild/);
  assert.match(error, /Dev \(100000000000000001\)/);
  assert.match(error, /Prod \(100000000000000009\)/);
});

test('selectSetupGuild : plusieurs serveurs, GUILD_ID valide suffit pour simuler', () => {
  assert.deepEqual(selectSetupGuild(GUILDS, { requestedGuildId: null, envGuildId: GUILDS[1].id, apply: false }), { ok: true, guild: GUILDS[1] });
  assert.equal(selectSetupGuild(GUILDS, { requestedGuildId: null, envGuildId: null, apply: false }).ok, false);
});

test('selectSetupGuild : --guild explicite, inconnu ou GUILD_ID inaccessible', () => {
  assert.deepEqual(selectSetupGuild(GUILDS, { requestedGuildId: GUILDS[1].id, envGuildId: null, apply: true }), { ok: true, guild: GUILDS[1] });
  assert.equal(selectSetupGuild(GUILDS, { requestedGuildId: '100000000000000077', envGuildId: null, apply: true }).ok, false);
  assert.equal(selectSetupGuild([GUILDS[0]], { requestedGuildId: null, envGuildId: '100000000000000077', apply: false }).ok, false);
  assert.equal(selectSetupGuild([], { requestedGuildId: null, envGuildId: null, apply: false }).ok, false);
});

test('normalizeChannelName ignore emojis, accents et casse', () => {
  assert.equal(normalizeChannelName('🧭・Le-Refuge'), 'le-refuge');
  assert.equal(normalizeChannelName('📡・activité'), 'activite');
  assert.equal(normalizeChannelName('🏔️ THE RIDGE'), 'the-ridge');
});

test('permissions manquantes : erreur lisible et aucun plan', () => {
  const result = planDiscordRefugeSetup({
    guild: guildSnapshot([], ['ViewChannel', 'SendMessages']),
    config: refugeConfig(),
    configuredChannels: {},
    options: NO_FLAGS,
  });
  assert.equal(result.ok, false);
  const message = (result as { errors: string[] }).errors.join();
  assert.match(message, /Gérer les salons/);
  assert.match(message, /Gérer les rôles/);
  assert.match(message, /Intégrer des liens/);
  assert.match(message, /Joindre des fichiers/);
});

test('administrateur : aucune permission manquante', () => {
  assert.deepEqual(missingBotPermissions(['Administrator']), []);
});

test('serveur vierge : catégorie, Refuge lecture seule et salon d’activité créés', () => {
  const result = plan();
  assert.deepEqual(
    result.steps.map(step => step.kind),
    ['create-category', 'create-text-channel', 'create-text-channel', 'edit-overwrites'],
  );
  const [category, refuge, activity, overwrites] = result.steps;
  assert.equal(category.kind === 'create-category' && category.name, WELCOME_CATEGORY_NAME);
  assert.equal(refuge.kind === 'create-text-channel' && refuge.name, REFUGE_CHANNEL_NAME);
  assert.equal(activity.kind === 'create-text-channel' && activity.name, ACTIVITY_CHANNEL_NAME);
  assert.deepEqual(refuge.kind === 'create-text-channel' && refuge.parent, { planned: 'welcome-category', name: WELCOME_CATEGORY_NAME });

  assert.equal(overwrites.kind, 'edit-overwrites');
  const [everyone, bot] = overwrites.kind === 'edit-overwrites' ? overwrites.overwrites : [];
  assert.deepEqual(everyone, {
    targetId: GUILD_ID,
    type: 'role',
    label: '@everyone',
    allow: ['ViewChannel', 'ReadMessageHistory', 'UseEmbeddedActivities'],
    deny: ['SendMessages', 'SendMessagesInThreads', 'CreatePublicThreads', 'CreatePrivateThreads', 'AddReactions'],
  });
  assert.equal(bot.targetId, BOT_ID);
  assert.deepEqual(bot.allow, ['ViewChannel', 'SendMessages', 'EmbedLinks', 'AttachFiles', 'ReadMessageHistory']);

  assert.deepEqual(decision(result, 'panelChannelId').next, { planned: 'refuge', name: REFUGE_CHANNEL_NAME });
  assert.deepEqual(decision(result, 'activityChannelId').next, { planned: 'activity', name: ACTIVITY_CHANNEL_NAME });
  for (const field of ['rocketLeagueChannelId', 'collectionChannelId', 'challengesChannelId'] as const) {
    assert.equal(decision(result, field).reason, 'not-found');
  }
  assert.equal(result.panel.action, 'create');
});

test('serveur déjà organisé : tout est réutilisé, rien n’est créé', () => {
  const category = channel('📢 Annonces', 'category');
  const refuge = channel('🧭・le-refuge', 'text', { parentId: category.id, overwrites: readOnlyOverwrites() });
  const commandes = channel('🤖・commandes');
  const rl = channel('🚗・rocket-league');
  const collection = channel('🃏・collection');
  const challenges = channel('🎯・challenges');
  const result = plan({
    guild: guildSnapshot([category, refuge, commandes, rl, collection, challenges]),
    config: refugeConfig({ panelChannelId: refuge.id }, { channelId: refuge.id, messageId: 'm1', signature: 's' }),
  });

  assert.deepEqual(result.steps, []);
  assert.equal(decision(result, 'panelChannelId').reason, 'unchanged');
  assert.equal(nextId(decision(result, 'activityChannelId')), commandes.id);
  assert.equal(nextId(decision(result, 'rocketLeagueChannelId')), rl.id);
  assert.equal(nextId(decision(result, 'collectionChannelId')), collection.id);
  assert.equal(nextId(decision(result, 'challengesChannelId')), challenges.id);
  assert.equal(result.panel.action, 'update');
});

test('configs existantes (RL, Challenges, packs) prioritaires sur la détection par nom', () => {
  const rlByName = channel('rocket-league');
  const rlConfigured = channel('rl-matchs');
  const challengesConfigured = channel('défis-semaine');
  const packs = channel('ouvertures');
  const result = plan({
    guild: guildSnapshot([rlByName, rlConfigured, challengesConfigured, packs]),
    configuredChannels: { rocketLeagueChannelId: rlConfigured.id, challengesChannelId: challengesConfigured.id, collectionChannelId: packs.id },
  });
  assert.equal(nextId(decision(result, 'rocketLeagueChannelId')), rlConfigured.id);
  assert.equal(nextId(decision(result, 'challengesChannelId')), challengesConfigured.id);
  assert.equal(nextId(decision(result, 'collectionChannelId')), packs.id);
  assert.match(decision(result, 'rocketLeagueChannelId').source!, /Rocket League/);
});

test('config existante pointant vers un salon supprimé : détection par nom', () => {
  const rl = channel('rocket-league');
  const result = plan({ guild: guildSnapshot([rl]), configuredChannels: { rocketLeagueChannelId: '199999999999999999' } });
  assert.equal(nextId(decision(result, 'rocketLeagueChannelId')), rl.id);
});

test('catégorie d’accueil détectée par nom ou par ses salons annonces / patchnote', () => {
  const ridge = channel('🏔️ THE RIDGE', 'category');
  const byName = plan({ guild: guildSnapshot([channel('Jeux', 'category'), ridge]) });
  const refugeStep = byName.steps.find(step => step.kind === 'create-text-channel' && step.key === 'refuge');
  assert.deepEqual(refugeStep && refugeStep.kind === 'create-text-channel' && refugeStep.parent, { id: ridge.id, name: ridge.name });
  assert.ok(!byName.steps.some(step => step.kind === 'create-category'));

  const infos = channel('Infos', 'category');
  const holding = plan({ guild: guildSnapshot([infos, channel('📌・patchnotes', 'text', { parentId: infos.id })]) });
  const created = holding.steps.find(step => step.kind === 'create-text-channel');
  assert.deepEqual(created && created.kind === 'create-text-channel' && created.parent, { id: infos.id, name: infos.name });
});

test('salon d’activité réutilisé sans renommage par défaut', () => {
  const commandes = channel('commandes');
  const result = plan({ guild: guildSnapshot([commandes]) });
  assert.ok(!result.steps.some(step => step.kind === 'rename-channel'));
  assert.ok(!result.steps.some(step => step.kind === 'create-text-channel' && step.key === 'activity'));
  assert.equal(nextId(decision(result, 'activityChannelId')), commandes.id);
});

test('--rename-activity renomme le salon d’activité réutilisé', () => {
  const commandes = channel('🤖・commandes');
  const result = plan({ guild: guildSnapshot([commandes]), options: { renameActivity: true, forceConfig: false } });
  const rename = result.steps.find(step => step.kind === 'rename-channel');
  assert.deepEqual(rename, { kind: 'rename-channel', channel: { id: commandes.id, name: commandes.name }, name: ACTIVITY_CHANNEL_NAME });
});

test('--rename-activity ne renomme jamais un salon sans rapport ni un salon déjà nommé', () => {
  const general = channel('général');
  const chosenByAdmin = plan({ guild: guildSnapshot([general]), config: refugeConfig({ activityChannelId: general.id }), options: { renameActivity: true, forceConfig: false } });
  assert.ok(!chosenByAdmin.steps.some(step => step.kind === 'rename-channel'));

  const done = channel(ACTIVITY_CHANNEL_NAME);
  const already = plan({ guild: guildSnapshot([done]), options: { renameActivity: true, forceConfig: false } });
  assert.ok(!already.steps.some(step => step.kind === 'rename-channel'));
  assert.ok(already.notes.some(note => note.includes('--rename-activity')));
});

test('fusion sans écrasement : un salon déjà choisi est conservé, les vides sont remplis', () => {
  const general = channel('général');
  const rl = channel('rocket-league');
  const challenges = channel('challenges');
  const chosenChallenges = channel('défis');
  const result = plan({
    guild: guildSnapshot([general, rl, challenges, chosenChallenges]),
    config: refugeConfig({ activityChannelId: general.id, challengesChannelId: chosenChallenges.id }),
  });
  assert.deepEqual(decision(result, 'activityChannelId'), { field: 'activityChannelId', current: general.id, next: null, reason: 'kept', source: null });
  assert.equal(decision(result, 'challengesChannelId').reason, 'kept');
  assert.equal(nextId(decision(result, 'rocketLeagueChannelId')), rl.id);
  assert.ok(!result.steps.some(step => step.kind === 'create-text-channel' && step.key === 'activity'));
});

test('un fil configuré (même archivé, relu à part) est conservé comme un salon valide', () => {
  const thread = channel('annonces-rl', 'thread');
  const result = plan({ guild: guildSnapshot([thread, channel('rocket-league')]), config: refugeConfig({ rocketLeagueChannelId: thread.id }) });
  assert.equal(decision(result, 'rocketLeagueChannelId').reason, 'kept');
});

test('--force-config remplace les salons déjà choisis par ceux détectés', () => {
  const general = channel('général');
  const commandes = channel('commandes');
  const result = plan({
    guild: guildSnapshot([general, commandes]),
    config: refugeConfig({ activityChannelId: general.id }),
    options: { renameActivity: false, forceConfig: true },
  });
  const activity = decision(result, 'activityChannelId');
  assert.equal(activity.reason, 'forced');
  assert.equal(nextId(activity), commandes.id);
});

test('--force-config ne remplace pas un salon valide quand rien n’est détecté', () => {
  const general = channel('général');
  const result = plan({ guild: guildSnapshot([general]), config: refugeConfig({ activityChannelId: general.id }), options: { renameActivity: false, forceConfig: true } });
  assert.equal(decision(result, 'activityChannelId').reason, 'kept');
  assert.ok(!result.steps.some(step => step.kind === 'create-text-channel' && step.key === 'activity'));
});

test('un salon configuré mais supprimé est remplacé même sans --force-config', () => {
  const commandes = channel('commandes');
  const result = plan({ guild: guildSnapshot([commandes]), config: refugeConfig({ activityChannelId: '199999999999999999' }) });
  const activity = decision(result, 'activityChannelId');
  assert.equal(activity.reason, 'replaced-stale');
  assert.equal(nextId(activity), commandes.id);
});

test('panelChannelId est toujours aligné sur le salon du Refuge', () => {
  const refuge = channel('le-refuge');
  const other = channel('accueil');
  const result = plan({ guild: guildSnapshot([refuge, other]), config: refugeConfig({ panelChannelId: other.id }, { channelId: other.id, messageId: 'm1', signature: 's' }) });
  assert.equal(nextId(decision(result, 'panelChannelId')), refuge.id);
  assert.equal(result.panel.action, 'move');
  assert.ok(result.notes.some(note => note.includes('déplacé')));
});

test('Refuge existant : seules les permissions manquantes sont réglées', () => {
  const overwrites = readOnlyOverwrites();
  overwrites[0] = { ...overwrites[0], allow: ['ViewChannel', 'ReadMessageHistory'] };
  const refuge = channel('🧭・le-refuge', 'text', { overwrites });
  const result = plan({ guild: guildSnapshot([refuge]) });
  const step = result.steps.find(entry => entry.kind === 'edit-overwrites');
  assert.deepEqual(step, {
    kind: 'edit-overwrites',
    channel: { id: refuge.id, name: refuge.name },
    overwrites: [{ targetId: GUILD_ID, type: 'role', label: '@everyone', allow: ['UseEmbeddedActivities'], deny: [] }],
  });
});

test('plusieurs salons « le-refuge » : celui du panneau configuré est préféré', () => {
  const first = channel('le-refuge');
  const configured = channel('🧭・le-refuge');
  const result = plan({ guild: guildSnapshot([first, configured]), config: refugeConfig({ panelChannelId: configured.id }) });
  assert.equal(decision(result, 'panelChannelId').reason, 'unchanged');
  assert.deepEqual(result.panel.channel, { id: configured.id, name: configured.name });
});

test('les salons vocaux, forums et catégories ne sont jamais pris pour des salons textuels', () => {
  const result = plan({ guild: guildSnapshot([channel('le-refuge', 'other'), channel('commandes', 'category'), channel('rocket-league', 'other')]) });
  assert.ok(result.steps.some(step => step.kind === 'create-text-channel' && step.key === 'refuge'));
  assert.ok(result.steps.some(step => step.kind === 'create-text-channel' && step.key === 'activity'));
  assert.equal(decision(result, 'rocketLeagueChannelId').reason, 'not-found');
});

test('zéro suppression : le plan ne contient jamais d’action destructive', () => {
  const scenarios = [
    plan(),
    plan({ guild: guildSnapshot([channel('le-refuge'), channel('commandes')]), options: { renameActivity: true, forceConfig: true } }),
  ];
  for (const result of scenarios) {
    for (const step of result.steps) assert.ok(['create-category', 'create-text-channel', 'rename-channel', 'edit-overwrites'].includes(step.kind));
    assert.ok(!JSON.stringify(result.steps).includes('delete'));
  }
});

test('idempotence : rejouer le plan sur le serveur obtenu ne prévoit plus rien', () => {
  const category = channel(WELCOME_CATEGORY_NAME, 'category');
  const refuge = channel(REFUGE_CHANNEL_NAME, 'text', { parentId: category.id, overwrites: readOnlyOverwrites() });
  const activity = channel(ACTIVITY_CHANNEL_NAME, 'text', { parentId: category.id });
  const result = plan({
    guild: guildSnapshot([category, refuge, activity]),
    config: refugeConfig({ panelChannelId: refuge.id, activityChannelId: activity.id }, { channelId: refuge.id, messageId: 'm1', signature: 's' }),
  });
  assert.deepEqual(result.steps, []);
  assert.ok(result.config.every(entry => entry.next === null));
});
