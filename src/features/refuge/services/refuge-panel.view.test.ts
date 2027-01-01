import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ButtonStyle, ComponentType, type APIContainerComponent } from 'discord.js';
import { launchButtonId, parseLaunchButtonId } from '../../activity/activity-views';
import { activityViews } from '../../activity/activity-view-catalog';
import { parseRefugeActionId } from '../refuge-action-id';
import { REFUGE_SECTIONS, type RefugePanelSection } from '../refuge-panel.catalog';
import { REFUGE_UNIVERSE_MENU_ID } from '../refuge-universe-id';
import { REFUGE_ACTION_KEYS } from '../refuge.types';
import { SKY } from '../../../shared/visual-identity/palette';
import { defaultRefugeSettings } from './refuge-config.rules';
import type { RefugeScene } from '../refuge-scene.types';
import {
  MAX_BUTTONS_PER_ROW,
  MAX_PANEL_ROWS,
  panelLayout,
  panelLayoutErrors,
  REFUGE_ACCENT_COLOR,
  refugePanel,
  UNIVERSE_MENU_PLACEHOLDER,
} from './refuge-panel.view';
import { ascensionRecordsPanel } from './refuge-records.view';
import { universeCard } from './refuge-universe.view';

type Row = { type: ComponentType; components: { type: ComponentType; custom_id?: string; style?: ButtonStyle; placeholder?: string; options?: { value: string }[] }[] };

const rowsOf = (container: APIContainerComponent) => container.components.filter(component => component.type === ComponentType.ActionRow) as unknown as Row[];

function buttonIds(container: APIContainerComponent): string[][] {
  return rowsOf(container)
    .filter(row => row.components[0]?.type === ComponentType.Button)
    .map(row => row.components.map(button => button.custom_id ?? ''));
}

function universeMenu(container: APIContainerComponent) {
  return rowsOf(container).flatMap(row => row.components).find(component => component.type === ComponentType.StringSelect);
}

const menuValues = (container: APIContainerComponent) => universeMenu(container)?.options?.map(option => option.value) ?? [];
const texts = (container: APIContainerComponent) => container.components.flatMap(component => (component.type === ComponentType.TextDisplay ? [component.content] : []));
const cardIds = (universeId: string, settings = defaultRefugeSettings()) => buttonIds(universeCard(settings, universeId)!.toJSON()).flat();

test('panneau par défaut, comme la maquette : Ouvrir et Daily en tête, Mon espace, Progression avec Expédition, puis le menu des univers', () => {
  const json = refugePanel(defaultRefugeSettings()).toJSON();
  assert.deepEqual(buttonIds(json), [
    ['activity:open:home', 'refuge:action:daily'],
    ['refuge:action:profile', 'refuge:action:balance', 'refuge:action:roles'],
    ['refuge:action:expedition', 'activity:open:inventory', 'activity:open:shop', 'refuge:action:leaderboard'],
  ]);
  const menu = universeMenu(json);
  assert.equal(menu?.custom_id, REFUGE_UNIVERSE_MENU_ID);
  assert.equal(menu?.placeholder, UNIVERSE_MENU_PLACEHOLDER);
  assert.deepEqual(menuValues(json), ['rocket-league', 'collection', 'arena', 'ascension']);
  const last = json.components.at(-1);
  assert.ok(last?.type === ComponentType.ActionRow && last.components[0].type === ComponentType.StringSelect);
});

test('ni titre ni description : sans scène, le panneau n’est que boutons et menu', () => {
  const json = refugePanel(defaultRefugeSettings()).toJSON();
  assert.deepEqual(texts(json), []);
  assert.ok(json.components.every(component => component.type === ComponentType.ActionRow));
});

test('Ouvrir en bleu, Daily en vert, le reste en gris', () => {
  const styles = rowsOf(refugePanel(defaultRefugeSettings()).toJSON()).flatMap(row => row.components.map(button => [button.custom_id, button.style]));
  assert.deepEqual(styles.slice(0, 3), [
    ['activity:open:home', ButtonStyle.Primary],
    ['refuge:action:daily', ButtonStyle.Success],
    ['refuge:action:profile', ButtonStyle.Secondary],
  ]);
});

test('chaque action du ticket a son bouton refuge:action:<clé>', () => {
  const actions = REFUGE_SECTIONS.flatMap(s => s.buttons).filter(b => b.kind === 'action').map(b => b.key);
  assert.deepEqual([...actions].sort(), [...REFUGE_ACTION_KEYS].sort());
  for (const key of REFUGE_ACTION_KEYS) assert.equal(parseRefugeActionId(`refuge:action:${key}`), key);
  assert.equal(parseRefugeActionId('refuge:action:unknown'), null);
  assert.equal(parseRefugeActionId('activity:open:home'), null);
});

test('les boutons Activity, du panneau comme des univers, ouvrent des vues déclarées avec le même customId que launchButtonId', () => {
  const views = activityViews();
  const settings = defaultRefugeSettings();
  const panelIds = buttonIds(refugePanel(settings).toJSON()).flat();
  const universeIds = menuValues(refugePanel(settings).toJSON()).flatMap(id => cardIds(id, settings));
  const launchIds = [...panelIds, ...universeIds].filter(id => id.startsWith('activity:open:'));
  assert.deepEqual(launchIds, [
    'activity:open:home',
    'activity:open:inventory',
    'activity:open:shop',
    'activity:open:tcg?section=album',
    'activity:open:tcg?section=boosters',
    'activity:open:tcg',
    'activity:open:arena',
    'activity:open:ascension',
  ]);
  for (const id of launchIds) {
    const target = parseLaunchButtonId(id, views);
    assert.ok(target, `vue Activity inconnue : ${id}`);
    assert.equal(id, launchButtonId(target));
  }
});

test('chaque univers répond par une carte privée avec ses accès', () => {
  assert.deepEqual(cardIds('rocket-league'), ['refuge:action:rl-rank', 'refuge:action:rl-leaderboard']);
  assert.deepEqual(cardIds('collection'), ['activity:open:tcg?section=album', 'activity:open:tcg?section=boosters', 'activity:open:tcg']);
  assert.deepEqual(cardIds('arena'), ['activity:open:arena']);
  assert.deepEqual(cardIds('ascension'), ['activity:open:ascension']);
  const card = universeCard(defaultRefugeSettings(), 'collection')!.toJSON();
  assert.equal(card.accent_color, REFUGE_ACCENT_COLOR);
  assert.match(texts(card)[0], /^### 🃏 Ridge TCG\n/);
  assert.equal(universeCard(defaultRefugeSettings(), 'my-space'), null);
  assert.equal(universeCard(defaultRefugeSettings(), 'inconnu'), null);
});

test('Tournois, coupé par défaut, retrouve sa place dans l’univers Rocket League une fois réactivé', () => {
  const settings = defaultRefugeSettings();
  settings.actions['rl-tournaments'].enabled = true;
  assert.deepEqual(cardIds('rocket-league', settings), ['refuge:action:rl-rank', 'refuge:action:rl-leaderboard', 'refuge:action:rl-tournaments']);
});

test('« Mes cartes » et « Boosters » ouvrent l’album et les boosters du Ridge TCG, jamais l’ancien Peak Hunters', () => {
  for (const [id, section] of [['activity:open:tcg?section=album', 'album'], ['activity:open:tcg?section=boosters', 'boosters']]) {
    assert.ok(cardIds('collection').includes(id), `bouton absent : ${id}`);
    assert.deepEqual(parseLaunchButtonId(id, activityViews()), { view: 'tcg', params: { section } });
  }
});

test('sections et boutons désactivés disparaissent, l’ordre choisi est respecté par emplacement', () => {
  const settings = defaultRefugeSettings();
  settings.sections = [
    { id: 'ascension', enabled: true },
    { id: 'progression', enabled: true },
    { id: 'collection', enabled: true },
    { id: 'rocket-league', enabled: false },
    { id: 'my-space', enabled: true },
    { id: 'essentials', enabled: true },
    { id: 'arena', enabled: false },
  ];
  settings.actions.balance.enabled = false;
  settings.activityButtons.shop = false;
  settings.activityButtons.inventory = false;
  settings.actions.leaderboard.enabled = false;
  settings.activityButtons.ascension = false;
  const json = refugePanel(settings).toJSON();
  assert.deepEqual(buttonIds(json), [
    ['activity:open:home', 'refuge:action:daily'],
    ['refuge:action:expedition'],
    ['refuge:action:profile', 'refuge:action:roles'],
  ]);
  assert.deepEqual(menuValues(json), ['collection']);
});

test('sans univers actif, pas de menu', () => {
  const settings = defaultRefugeSettings();
  for (const section of settings.sections) section.enabled = ['essentials', 'my-space'].includes(section.id);
  assert.equal(universeMenu(refugePanel(settings).toJSON()), undefined);
});

test('limites Discord : 5 lignes menu compris, 5 boutons par ligne, et au moins un accès', () => {
  const settings = defaultRefugeSettings();
  for (const section of settings.sections) section.enabled = false;
  assert.deepEqual(panelLayoutErrors(panelLayout(settings)), ['Le panneau doit garder au moins un bouton actif.']);
  assert.throws(() => refugePanel(settings), /au moins un bouton/);

  const onlyUniverse = defaultRefugeSettings();
  for (const section of onlyUniverse.sections) section.enabled = section.id === 'arena';
  assert.deepEqual(panelLayoutErrors(panelLayout(onlyUniverse)), []);

  const wide: RefugePanelSection = { ...REFUGE_SECTIONS[1], buttons: Array.from({ length: MAX_BUTTONS_PER_ROW + 1 }, () => REFUGE_SECTIONS[1].buttons[0]) };
  assert.match(panelLayoutErrors(panelLayout(defaultRefugeSettings(), [wide])).join(), /dépasse 5 boutons/);

  const row = { section: REFUGE_SECTIONS[1], buttons: [REFUGE_SECTIONS[1].buttons[0]] };
  const universe = { section: REFUGE_SECTIONS[6], buttons: [...REFUGE_SECTIONS[6].buttons] };
  assert.deepEqual(panelLayoutErrors({ rows: Array(MAX_PANEL_ROWS).fill(row), universes: [] }), []);
  assert.match(panelLayoutErrors({ rows: Array(MAX_PANEL_ROWS).fill(row), universes: [universe] }).join(), /5 lignes, menu des univers compris \(6/);
});

const SCENE: RefugeScene = {
  now: new Date('2026-12-28T09:00:00Z'),
  bannerName: 'refuge-abc.jpg',
  program: [{ emoji: '❓', title: 'Quiz du jour', detail: 'réponses à 22h', startsAt: new Date('2026-12-28T12:00:00Z'), live: false }],
};

test('scène : bannière en tête, accent bleu, Topo condensé juste dessous, puis les mêmes boutons', () => {
  const settings = defaultRefugeSettings();
  const json = refugePanel(settings, undefined, SCENE).toJSON();
  assert.equal(json.accent_color, Number.parseInt(SKY.slice(1), 16));
  const [banner, topo] = json.components;
  assert.ok(banner.type === ComponentType.MediaGallery);
  assert.equal(banner.items[0].media.url, 'attachment://refuge-abc.jpg');
  assert.ok(banner.items[0].description);
  assert.ok(topo.type === ComponentType.TextDisplay);
  assert.equal(topo.content, '### 📍 Topo du jour\n**13 h**　Quiz du jour');
  assert.ok(!texts(json).some(content => content.includes('Veillée')));
  assert.deepEqual(buttonIds(json), buttonIds(refugePanel(settings).toJSON()));
  assert.deepEqual(menuValues(json), menuValues(refugePanel(settings).toJSON()));
});

test('scène sans bannière : le reste s’affiche, rien de cassé', () => {
  const json = refugePanel(defaultRefugeSettings(), undefined, { ...SCENE, bannerName: null }).toJSON();
  assert.notEqual(json.components[0].type, ComponentType.MediaGallery);
  assert.match(JSON.stringify(json), /Topo du jour/);
});

function componentCount(component: { components?: unknown[]; accessory?: unknown }): number {
  const children = (component.components ?? []) as { components?: unknown[] }[];
  return 1 + children.reduce((sum, child) => sum + componentCount(child), 0) + (component.accessory ? 1 : 0);
}

test('tout activé, scène complète et records : sous la limite de 40 composants d’un message Discord', () => {
  const settings = defaultRefugeSettings();
  for (const key of REFUGE_ACTION_KEYS) settings.actions[key].enabled = true;
  const records = ascensionRecordsPanel([{ name: 'Le Ridge', difficulty: 'moyen', top: [{ rank: 1, displayName: 'A', characterId: 'aube', characterName: 'B', time: '1:00.00', achievedAt: null }] }]);
  const total = [refugePanel(settings, REFUGE_SECTIONS, SCENE), records].reduce((sum, container) => sum + componentCount(container.toJSON()), 0);
  assert.ok(total <= 40, `${total} composants`);
});
