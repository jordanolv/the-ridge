import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { activityLaunchButtonId } from '../../shared/activity/launch-button';
import { activityViews, allActivityViews } from './activity-view-catalog';
import { byViewOrder, defineActivityView, launchableViewIds, launchButtonId, normalizeLaunchTarget, parseLaunchButtonId, publicViews, type ActivityViewDefinition } from './activity-views';
import { peakHuntersSection } from './views/peak-hunters.view';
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
    ['home', 'inventory', 'arena', 'tcg', 'peak-hunters', 'shop', 'parties', 'stats', 'leaderboards', 'ascension', 'me', 'rocket-league'],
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

const PEAK_HUNTERS = (params: Record<string, string>) => ({ view: 'peak-hunters', params });

test('Packs, Expéditions et Collection ne forment plus qu’un onglet Expédition', () => {
  const views = activityViews();
  for (const legacy of ['packs', 'expeditions', 'collection']) assert.ok(!views.some(view => view.id === legacy), `vue ${legacy} encore déclarée`);
  const peakHunters = views.find(view => view.id === 'peak-hunters');
  assert.equal(peakHunters?.label, 'Expédition');
  assert.equal(peakHunters?.emoji, '🏔️');
  assert.deepEqual(
    JSON.stringify(activityPanel(views).toJSON()).match(/activity:open:[\w-]+/g)?.filter(id => /packs|expeditions|collection|peak-hunters/.test(id)),
    ['activity:open:peak-hunters'],
  );
});

test('les boutons déjà publiés vers Packs, Expéditions et Collection ouvrent le bon sous-onglet', () => {
  const views = activityViews();
  assert.deepEqual(parseLaunchButtonId('activity:open:packs', views), PEAK_HUNTERS({ section: 'packs' }));
  assert.deepEqual(parseLaunchButtonId('activity:open:expeditions', views), PEAK_HUNTERS({ section: 'expeditions' }));
  assert.deepEqual(parseLaunchButtonId('activity:open:collection', views), PEAK_HUNTERS({ section: 'collection' }));
  assert.deepEqual(
    parseLaunchButtonId('activity:open:collection?user=123456789012345678', views),
    PEAK_HUNTERS({ section: 'collection', user: '123456789012345678' }),
  );
});

test('les raccourcis internes vers les anciennes vues se résolvent comme côté Activity', () => {
  const views = activityViews();
  assert.deepEqual(normalizeLaunchTarget({ view: 'packs' }, views), PEAK_HUNTERS({ section: 'packs' }));
  assert.deepEqual(normalizeLaunchTarget({ view: 'expeditions', params: {} }, views), PEAK_HUNTERS({ section: 'expeditions' }));
  assert.deepEqual(normalizeLaunchTarget({ view: 'collection', params: { user: '123' } }, views), PEAK_HUNTERS({ section: 'collection', user: '123' }));
  assert.deepEqual(normalizeLaunchTarget({ view: 'collection', params: { section: 'packs' } }, views), PEAK_HUNTERS({ section: 'collection' }));
  assert.equal(normalizeLaunchTarget({ view: 'collection', params: { user: '../x' } }, views), null);
  assert.equal(normalizeLaunchTarget({ view: 'collection', params: { board: 'x' } }, views), null);
  for (const id of ['packs', 'expeditions', 'collection', 'peak-hunters']) assert.ok(launchableViewIds(views).includes(id));
});

test('peak-hunters se lance directement sur chaque sous-onglet, album d’un membre compris', () => {
  const views = activityViews();
  for (const section of ['packs', 'expeditions', 'collection']) {
    const customId = launchButtonId(PEAK_HUNTERS({ section }));
    assert.equal(customId, `activity:open:peak-hunters?section=${section}`);
    assert.deepEqual(parseLaunchButtonId(customId, views), PEAK_HUNTERS({ section }));
  }
  const album = launchButtonId(PEAK_HUNTERS({ section: 'collection', user: '123456789012345678' }));
  assert.ok(album.length <= 100);
  assert.deepEqual(parseLaunchButtonId(album, views), PEAK_HUNTERS({ section: 'collection', user: '123456789012345678' }));
  assert.deepEqual(parseLaunchButtonId('activity:open:peak-hunters', views), PEAK_HUNTERS({}));
});

test('un sous-onglet absent ou inconnu retombe sur Packs', () => {
  assert.equal(peakHuntersSection(undefined), 'packs');
  assert.equal(peakHuntersSection('inconnu'), 'packs');
  assert.equal(peakHuntersSection('expeditions'), 'expeditions');
  assert.equal(peakHuntersSection('collection'), 'collection');
});

test('un alias mal formé ou qui impose un paramètre non prévu est refusé dès sa déclaration', () => {
  assert.throws(() => defineActivityView({ id: 'hub', label: 'Hub', emoji: '🏔️', order: 1, params: ['section'], aliases: { Old: { section: 'a' } } }));
  assert.throws(() => defineActivityView({ id: 'hub', label: 'Hub', emoji: '🏔️', order: 1, params: ['section'], aliases: { old: { tab: 'a' } } }));
});

test('la boutique accepte les anciens liens vers un sous-onglet au lieu de retomber sur l’accueil', () => {
  const views = activityViews();
  assert.deepEqual(normalizeLaunchTarget({ view: 'shop', params: { section: 'cosmetics' } }, views), { view: 'shop', params: { section: 'cosmetics' } });
  assert.deepEqual(normalizeLaunchTarget({ view: 'shop', params: { tab: 'packs' } }, views), { view: 'shop', params: { tab: 'packs' } });
  assert.deepEqual(parseLaunchButtonId('activity:open:shop?section=cosmetics', views), { view: 'shop', params: { section: 'cosmetics' } });
});

const HOME = (params: Record<string, string>) => ({ view: 'home', params });
const MEMBER_ID = '123456789012345678';

test('Profil et Nouveautés ne sont plus des onglets : ni vue, ni bouton du panneau', () => {
  const views = activityViews();
  const home = views.find(view => view.id === 'home');
  assert.equal(home?.label, 'Accueil');
  assert.equal(home?.emoji, '🏠');
  for (const legacy of ['profile', 'discover']) {
    assert.ok(!allActivityViews().some(view => view.id === legacy), `vue ${legacy} encore déclarée`);
    assert.ok(!JSON.stringify(activityPanel(views).toJSON()).includes(`activity:open:${legacy}`));
    assert.ok(launchableViewIds(views).includes(legacy));
  }
});

test('les boutons déjà publiés vers le profil ouvrent l’Accueil, ou la fiche du membre visé', () => {
  const views = activityViews();
  assert.deepEqual(parseLaunchButtonId('activity:open:profile', views), HOME({}));
  assert.deepEqual(parseLaunchButtonId(`activity:open:profile?user=${MEMBER_ID}`, views), HOME({ user: MEMBER_ID }));
  assert.deepEqual(normalizeLaunchTarget({ view: 'profile', params: { user: MEMBER_ID } }, views), HOME({ user: MEMBER_ID }));
  assert.equal(normalizeLaunchTarget({ view: 'profile', params: { user: '../x' } }, views), null);
  assert.ok(launchButtonId(HOME({ user: MEMBER_ID })).length <= 100);
});

test('un lien vers Nouveautés ouvre la sous-page de l’Accueil', () => {
  const views = activityViews();
  assert.deepEqual(parseLaunchButtonId('activity:open:discover', views), HOME({ section: 'discover' }));
  assert.deepEqual(normalizeLaunchTarget({ view: 'discover' }, views), HOME({ section: 'discover' }));
  assert.deepEqual(normalizeLaunchTarget({ view: 'home', params: { section: 'discover' } }, views), HOME({ section: 'discover' }));
});

test('Mon profil n’ajoute aucun bouton au panneau déjà publié, et « photos » y ouvre Mes photos', () => {
  const views = activityViews();
  assert.ok(views.some(view => view.id === 'me'));
  assert.deepEqual(parseLaunchButtonId('activity:open:photos', views), { view: 'me', params: { section: 'photos' } });
  assert.deepEqual(normalizeLaunchTarget({ view: 'me' }, views), { view: 'me', params: {} });
  const json = JSON.stringify(activityPanel(allActivityViews()).toJSON());
  assert.ok(!json.includes('activity:open:photos'));
  assert.ok(!json.includes('activity:open:me'));
});
