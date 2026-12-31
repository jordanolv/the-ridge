import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, TextDisplayBuilder, type APIButtonComponentWithCustomId } from 'discord.js';
import { REFUGE_ACTION_KEYS, type RefugeSettings } from '../refuge.types';
import {
  CONTEXTUAL_PUBLICATIONS,
  DISCORD_LIMITS,
  contextualButtonId,
  contextualButtons,
  contextualEchoRows,
  contextualRows,
  withContextualRows,
  type ContextualButton,
  type ContextualPublication,
} from './refuge-contextual-buttons';
import { defaultRefugeSettings } from './refuge-config.rules';

const OUTSIDE = { inThread: false };

const settingsWith = (patch: (settings: RefugeSettings) => void = () => {}): RefugeSettings => {
  const settings = defaultRefugeSettings();
  patch(settings);
  return settings;
};

const ids = (publication: ContextualPublication, settings = settingsWith(), placement = OUTSIDE) =>
  contextualButtons(publication, settings, placement).map(contextualButtonId);

const button = (customId: string) => new ButtonBuilder().setCustomId(customId).setLabel(customId).setStyle(ButtonStyle.Secondary);
const row = (...customIds: string[]) => new ActionRowBuilder<ButtonBuilder>().addComponents(customIds.map(button));
const rowIds = (rows: ActionRowBuilder<ButtonBuilder>[]) => rows.map(r => r.components.map(b => (b.toJSON() as APIButtonComponentWithCustomId).custom_id));

const SERVER_IDS = ['refuge:action:profile', 'refuge:action:leaderboard', 'activity:open:home'];
const BALANCE_IDS = ['refuge:action:balance', 'activity:open:shop', 'activity:open:home'];
const LEADERBOARD_IDS = ['refuge:action:leaderboard', 'activity:open:leaderboards'];
const DAILY_IDS = ['activity:open:home', 'activity:open:inventory', 'activity:open:shop'];
const RL_IDS = ['refuge:action:rl-rank', 'refuge:action:rl-leaderboard', 'activity:open:rocket-league'];

test('jeux de boutons par publication : profil, solde, classement, ranks RL, podium, boutique, tournois, collection, daily', () => {
  assert.deepEqual(ids('profile'), SERVER_IDS);
  assert.deepEqual(ids('balance'), BALANCE_IDS);
  assert.deepEqual(ids('leaderboard'), LEADERBOARD_IDS);
  for (const publication of ['rl-rank', 'rl-leaderboard', 'rl-podium'] as const) assert.deepEqual(ids(publication), RL_IDS, publication);
  assert.deepEqual(ids('rl-shop'), ['refuge:action:rl-rank', 'activity:open:rocket-league']);
  assert.deepEqual(ids('rl-tournament'), ['activity:open:rocket-league']);
  assert.deepEqual(ids('collection'), ['activity:open:packs', 'activity:open:collection']);
  assert.deepEqual(ids('daily'), DAILY_IDS);
  assert.deepEqual(ids('expedition'), ['refuge:action:expedition']);
});

test('boutique retirée du panneau : pas de bouton Boutique sous le daily ni sous le solde, le reste ne bouge pas', () => {
  const settings = settingsWith(s => { s.activityButtons.shop = false; });
  assert.deepEqual(ids('daily', settings), ['activity:open:home', 'activity:open:inventory']);
  assert.deepEqual(ids('balance', settings), ['refuge:action:balance', 'activity:open:home']);
  assert.deepEqual(ids('profile', settings), SERVER_IDS);
});

test('libellés attendus sous les cartes', () => {
  const labels = (publication: ContextualPublication) => contextualButtons(publication, settingsWith(), OUTSIDE).map(b => `${b.emoji} ${b.label}`);
  assert.deepEqual(labels('profile'), ['👤 Mon profil', '🏆 Classement', '🚀 Ouvrir The Ridge']);
  assert.deepEqual(labels('balance'), ['💰 Mon solde', '🛒 Boutique', '🚀 Ouvrir The Ridge']);
  assert.deepEqual(labels('leaderboard'), ['🏆 Classement', '📊 Classements (app)']);
  assert.deepEqual(labels('rl-rank'), ['🚗 Mon rank', '📊 Classement RL', '📱 Espace RL (app)']);
  assert.deepEqual(labels('collection'), ['📦 Ouvrir un booster', '🃏 Ma collection']);
  assert.deepEqual(labels('expedition'), ['🏔️ Partir en expédition']);
});

test('option du dashboard coupée : aucun bouton ajouté, les boutons métier restent intacts', () => {
  const off = settingsWith(settings => { settings.contextualButtonsEnabled = false; });
  for (const publication of CONTEXTUAL_PUBLICATIONS) assert.deepEqual(contextualButtons(publication, off, OUTSIDE), [], publication);

  const business = [row('rl:tournament:join:1', 'rl:tournament:leave:1')];
  const merged = withContextualRows(business, contextualButtons('rl-tournament', off, OUTSIDE));
  assert.deepEqual(merged, business);
  assert.deepEqual(contextualEchoRows({ key: 'profile', settings: off, inThread: false, existing: [] }), []);
});

test('une action désactivée au dashboard ne donne pas de bouton', () => {
  const settings = settingsWith(s => { s.actions['rl-leaderboard'] = { ...s.actions['rl-leaderboard'], enabled: false }; });
  assert.deepEqual(ids('rl-rank', settings), ['refuge:action:rl-rank', 'activity:open:rocket-league']);
});

test('dans un fil, les boutons d Activity sont retirés, les actions restent', () => {
  assert.deepEqual(ids('rl-rank', settingsWith(), { inThread: true }), ['refuge:action:rl-rank', 'refuge:action:rl-leaderboard']);
  assert.deepEqual(ids('collection', settingsWith(), { inThread: true }), []);
  assert.deepEqual(ids('expedition', settingsWith(), { inThread: true }), ['refuge:action:expedition']);
});

test('limites Discord : customId <= 100, <= 5 boutons par ligne, jamais plus de 5 lignes', () => {
  const settings = settingsWith();
  for (const publication of CONTEXTUAL_PUBLICATIONS) {
    for (const inThread of [false, true]) {
      const rows = contextualRows([], contextualButtons(publication, settings, { inThread }));
      for (const id of rowIds(rows).flat()) assert.ok(id.length <= DISCORD_LIMITS.customIdLength, id);
      for (const r of rows) assert.ok(r.components.length <= DISCORD_LIMITS.buttonsPerRow);
    }
  }

  const many: ContextualButton[] = REFUGE_ACTION_KEYS.flatMap(key => [
    { kind: 'action', key, emoji: '•', label: key },
    { kind: 'activity', view: `vue-${key}`, emoji: '•', label: key },
  ]);
  assert.deepEqual(contextualRows([], many).map(r => r.components.length), [5, 5, 5, 3]);
  assert.deepEqual(contextualRows([row('a'), row('b'), row('c'), row('d')], many).map(r => r.components.length), [5]);
  assert.deepEqual(contextualRows([row('a'), row('b'), row('c'), row('d'), row('e')], many), []);
});

test('pas de doublon : même customId, ou même vue d Activity même vers un onglet précis', () => {
  const existing = [row('refuge:action:rl-rank', 'activity:open:rocket-league?section=ranks')];
  assert.deepEqual(rowIds(contextualRows(existing, contextualButtons('rl-rank', settingsWith(), OUTSIDE))), [['refuge:action:rl-leaderboard']]);
  assert.deepEqual(contextualRows([row(...RL_IDS)], contextualButtons('rl-podium', settingsWith(), OUTSIDE)), []);
});

test('les boutons imbriqués d une carte Components V2 comptent aussi pour les doublons', () => {
  const card = new ContainerBuilder()
    .addTextDisplayComponents(new TextDisplayBuilder().setContent('Classement'))
    .addActionRowComponents(row('refuge:action:leaderboard'));
  const rows = contextualRows([card], contextualButtons('leaderboard', settingsWith(), OUTSIDE));
  assert.deepEqual(rowIds(rows), [['activity:open:leaderboards']]);
});

test('écho public : boutons selon l action, rien pour celles sans carte à refaire', () => {
  const settings = settingsWith();
  const echoIds = (key: (typeof REFUGE_ACTION_KEYS)[number], inThread = false) =>
    rowIds(contextualEchoRows({ key, settings, inThread, existing: [] }) as ActionRowBuilder<ButtonBuilder>[]).flat();
  assert.deepEqual(echoIds('profile'), SERVER_IDS);
  assert.deepEqual(echoIds('leaderboard'), LEADERBOARD_IDS);
  assert.deepEqual(echoIds('leaderboard', true), ['refuge:action:leaderboard']);
  assert.deepEqual(echoIds('rl-rank'), RL_IDS);
  assert.deepEqual(echoIds('rl-leaderboard', true), ['refuge:action:rl-rank', 'refuge:action:rl-leaderboard']);
  assert.deepEqual(echoIds('rl-tournaments'), ['activity:open:rocket-league']);
  assert.deepEqual(echoIds('balance'), BALANCE_IDS);
  assert.deepEqual(echoIds('balance', true), ['refuge:action:balance']);
  assert.deepEqual(echoIds('daily'), DAILY_IDS);
  assert.deepEqual(echoIds('daily', true), []);
  assert.deepEqual(echoIds('roles'), []);
  assert.deepEqual(echoIds('expedition'), []);
});
