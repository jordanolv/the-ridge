import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ComponentType, type APIContainerComponent } from 'discord.js';
import { launchButtonId, parseLaunchButtonId } from '../../activity/activity-views';
import { activityViews } from '../../activity/activity-view-catalog';
import { parseRefugeActionId } from '../refuge-action-id';
import { REFUGE_SECTIONS, type RefugePanelSection } from '../refuge-panel.catalog';
import { REFUGE_ACTION_KEYS } from '../refuge.types';
import { defaultRefugeSettings } from './refuge-config.rules';
import { MAX_BUTTONS_PER_ROW, MAX_PANEL_ROWS, panelLayoutErrors, panelRows, refugePanel } from './refuge-panel.view';

function buttonIds(container: APIContainerComponent): string[][] {
  return container.components
    .filter(component => component.type === ComponentType.ActionRow)
    .map(row => ('components' in row ? row.components : []).map(button => ('custom_id' in button ? button.custom_id : '')));
}

test('le panneau par défaut : 4 lignes de boutons dans l’ordre du ticket', () => {
  const json = refugePanel(defaultRefugeSettings()).toJSON();
  assert.deepEqual(buttonIds(json), [
    ['refuge:action:profile', 'refuge:action:balance', 'refuge:action:daily'],
    ['refuge:action:leaderboard', 'activity:open:inventory', 'activity:open:shop'],
    ['refuge:action:rl-rank', 'refuge:action:rl-leaderboard'],
    ['activity:open:collection', 'activity:open:packs', 'activity:open:home'],
  ]);
  const header = json.components[0];
  assert.ok(header.type === ComponentType.TextDisplay && header.content.startsWith('## 🏔️ Le Refuge'));
});

test('chaque action du ticket a son bouton refuge:action:<clé>', () => {
  const actions = REFUGE_SECTIONS.flatMap(s => s.buttons).filter(b => b.kind === 'action').map(b => b.key);
  assert.deepEqual([...actions].sort(), [...REFUGE_ACTION_KEYS].sort());
  for (const key of REFUGE_ACTION_KEYS) assert.equal(parseRefugeActionId(`refuge:action:${key}`), key);
  assert.equal(parseRefugeActionId('refuge:action:unknown'), null);
  assert.equal(parseRefugeActionId('activity:open:home'), null);
});

test('les boutons Activity ouvrent des vues réellement déclarées (ou leurs alias), avec le même customId que launchButtonId', () => {
  const views = activityViews();
  const json = refugePanel(defaultRefugeSettings()).toJSON();
  const launchIds = buttonIds(json).flat().filter(id => id.startsWith('activity:open:'));
  assert.equal(launchIds.length, 5);
  assert.ok(!launchIds.includes('activity:open:admin'));
  for (const id of launchIds) {
    const view = id.slice('activity:open:'.length);
    assert.ok(parseLaunchButtonId(id, views), `vue Activity inconnue : ${view}`);
    assert.equal(id, launchButtonId({ view, params: {} }));
  }
});

test('Tournois, coupé par défaut, retrouve sa place sur la ligne RL une fois réactivé', () => {
  const settings = defaultRefugeSettings();
  settings.actions['rl-tournaments'].enabled = true;
  assert.deepEqual(buttonIds(refugePanel(settings).toJSON())[2], ['refuge:action:rl-rank', 'refuge:action:rl-leaderboard', 'refuge:action:rl-tournaments']);
});

test('sections et boutons désactivés disparaissent, l’ordre des sections est respecté', () => {
  const settings = defaultRefugeSettings();
  settings.sections = [
    { id: 'collection', enabled: true },
    { id: 'rocket-league', enabled: false },
    { id: 'my-space', enabled: true },
    { id: 'progression', enabled: true },
  ];
  settings.actions.balance.enabled = false;
  settings.activityButtons.shop = false;
  settings.activityButtons.inventory = false;
  settings.actions.leaderboard.enabled = false;
  assert.deepEqual(buttonIds(refugePanel(settings).toJSON()), [
    ['activity:open:collection', 'activity:open:packs', 'activity:open:home'],
    ['refuge:action:profile', 'refuge:action:daily'],
  ]);
});

test('limites Discord : 5 lignes × 5 boutons, et au moins un bouton', () => {
  const settings = defaultRefugeSettings();
  for (const section of settings.sections) section.enabled = false;
  assert.deepEqual(panelLayoutErrors(panelRows(settings)), ['Le panneau doit garder au moins un bouton actif.']);
  assert.throws(() => refugePanel(settings), /au moins un bouton/);

  const wide: RefugePanelSection = { ...REFUGE_SECTIONS[0], buttons: Array.from({ length: MAX_BUTTONS_PER_ROW + 1 }, () => REFUGE_SECTIONS[0].buttons[0]) };
  assert.match(panelLayoutErrors(panelRows(defaultRefugeSettings(), [wide])).join(), /dépasse 5 boutons/);

  const many = Array.from({ length: MAX_PANEL_ROWS + 1 }, (_, i) => ({ section: { ...REFUGE_SECTIONS[0], label: `S${i}` }, buttons: [REFUGE_SECTIONS[0].buttons[0]] }));
  assert.match(panelLayoutErrors(many).join(), /5 lignes/);
});

test('« Mes cartes » et « Boosters » ouvrent Peak Hunters sur le bon sous-onglet', () => {
  const settings = defaultRefugeSettings();
  const json = refugePanel(settings).toJSON();
  const ids = buttonIds(json).flat();
  for (const [id, section] of [['activity:open:collection', 'collection'], ['activity:open:packs', 'packs']]) {
    assert.ok(ids.includes(id), `bouton absent : ${id}`);
    assert.deepEqual(parseLaunchButtonId(id, activityViews()), { view: 'peak-hunters', params: { section } });
  }
});
