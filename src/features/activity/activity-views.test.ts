import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { activityLaunchButtonId } from '../../shared/activity/launch-button';
import { activityViews, allActivityViews } from './activity-view-catalog';
import { byViewOrder, defineActivityView, launchButtonId, normalizeLaunchTarget, parseLaunchButtonId, publicViews, type ActivityViewDefinition } from './activity-views';
import { activityPanel } from './services/activity-panel.view';

const VIEWS: ActivityViewDefinition[] = [
  { id: 'home', label: 'Accueil', emoji: '🏕️', order: 0 },
  { id: 'collection', label: 'Collection', emoji: '🏔️', order: 40, params: ['user'] },
];

test('une cible connue passe, ses paramètres prévus aussi', () => {
  assert.deepEqual(normalizeLaunchTarget({ view: 'collection', params: { user: '123456789012345678' } }, VIEWS), {
    view: 'collection',
    params: { user: '123456789012345678' },
  });
  assert.deepEqual(normalizeLaunchTarget({ view: 'home' }, VIEWS), { view: 'home', params: {} });
});

test('vue inconnue, paramètre non prévu ou valeur douteuse : refusés', () => {
  assert.equal(normalizeLaunchTarget({ view: 'admin' }, VIEWS), null);
  assert.equal(normalizeLaunchTarget({ view: 'home', params: { user: '1' } }, VIEWS), null);
  assert.equal(normalizeLaunchTarget({ view: 'collection', params: { user: '../../x' } }, VIEWS), null);
  assert.equal(normalizeLaunchTarget({ view: 'collection', params: { user: 42 } }, VIEWS), null);
  assert.equal(normalizeLaunchTarget({ view: 'collection', params: 'user=1' }, VIEWS), null);
  assert.equal(normalizeLaunchTarget('home', VIEWS), null);
  assert.equal(normalizeLaunchTarget(null, VIEWS), null);
});

test('le customId d’un bouton porte la cible et se relit à l’identique', () => {
  const target = { view: 'collection', params: { user: '123456789012345678' } };
  const customId = launchButtonId(target);
  assert.equal(customId, 'activity:open:collection?user=123456789012345678');
  assert.deepEqual(parseLaunchButtonId(customId, VIEWS), target);
  assert.deepEqual(parseLaunchButtonId('activity:open:home', VIEWS), { view: 'home', params: {} });
  assert.equal(parseLaunchButtonId('activity:open:disparue', VIEWS), null);
  assert.equal(parseLaunchButtonId('mountain:home', VIEWS), null);
});

test('un identifiant de vue mal formé est refusé dès sa déclaration', () => {
  assert.throws(() => defineActivityView({ id: 'Rocket League', label: 'RL', emoji: '🚗', order: 1 }));
});

test('le catalogue charge chaque vue une fois, dans l’ordre, avec sa page côté Activity', () => {
  const views = activityViews();
  assert.deepEqual(
    views.map(view => view.id),
    ['home', 'profile', 'packs', 'shop', 'expeditions', 'parties', 'stats', 'leaderboards', 'collection', 'inventory', 'rocket-league', 'discover'],
  );
  const pagesDir = path.resolve(__dirname, '../../../activity/src/views');
  for (const view of allActivityViews()) {
    assert.ok(fs.existsSync(path.join(pagesDir, `${view.id}.view.tsx`)), `page manquante pour la vue ${view.id}`);
    assert.ok(launchButtonId({ view: view.id, params: {} }).length <= 100);
  }
  for (const section of ['ranks', 'tournaments', 'shop']) {
    assert.deepEqual(parseLaunchButtonId(activityLaunchButtonId('rocket-league', { section }), views), {
      view: 'rocket-league',
      params: { section },
    });
  }
});

test('les boutons « Jeux » des récaps déjà publiés ne mènent plus à une vue', () => {
  assert.equal(parseLaunchButtonId('activity:open:games?section=jeux', activityViews()), null);
  assert.equal(normalizeLaunchTarget({ view: 'games', params: {} }, activityViews()), null);
});

test('byViewOrder trie par order puis départage les égalités par id', () => {
  const sample: ActivityViewDefinition[] = [
    { id: 'stats', label: 'Stats', emoji: '📊', order: 20 },
    { id: 'bingo', label: 'Bingo', emoji: '🎱', order: 20 },
    { id: 'home', label: 'Accueil', emoji: '🏕️', order: 0 },
    { id: 'arcade', label: 'Arcade', emoji: '🕹️', order: 20 },
  ];
  assert.deepEqual(
    [...sample].sort(byViewOrder).map(view => view.id),
    ['home', 'arcade', 'bingo', 'stats'],
  );
  assert.deepEqual(
    [...sample].reverse().sort(byViewOrder).map(view => view.id),
    ['home', 'arcade', 'bingo', 'stats'],
  );
});

test('la vue Admin existe, avec sa page, mais reste hors du catalogue public', () => {
  const admin = allActivityViews().find(view => view.id === 'admin');
  assert.equal(admin?.audience, 'admins');
  assert.equal(admin?.emoji, '⚙️');
  assert.ok(!activityViews().some(view => view.id === 'admin'));
  assert.deepEqual(publicViews(allActivityViews()), [...activityViews()]);
});

test('aucun bouton ni lancement ne peut viser la vue Admin', () => {
  assert.equal(parseLaunchButtonId('activity:open:admin', activityViews()), null);
  assert.equal(parseLaunchButtonId('activity:open:admin?section=overview', activityViews()), null);
  assert.equal(normalizeLaunchTarget({ view: 'admin', params: {} }, activityViews()), null);
});

test('le panneau /panneau-activite n’affiche jamais de bouton Admin, même si on lui passe toutes les vues', () => {
  const json = JSON.stringify(activityPanel(allActivityViews()).toJSON());
  assert.ok(!json.includes('activity:open:admin'));
  assert.ok(!json.includes('"Admin"'));
  assert.ok(json.includes('activity:open:home'));
});
