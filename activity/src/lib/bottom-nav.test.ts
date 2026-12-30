import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitBottomNav } from './bottom-nav.ts';

const views = (...ids: string[]) => ids.map(id => ({ id }));
const ids = (list: { id: string }[]) => list.map(view => view.id);

test('barre du bas : Accueil, Inventaire, Boutique, Ridge TCG restent fixes, l’Arène part en tête de « Plus »', () => {
  const { tabs, more } = splitBottomNav(views('home', 'inventory', 'arena', 'tcg', 'shop', 'parties', 'stats', 'ascension', 'rocket-league'));
  assert.deepEqual(ids(tabs), ['home', 'inventory', 'shop', 'tcg']);
  assert.deepEqual(ids(more), ['arena', 'parties', 'stats', 'ascension', 'rocket-league']);
});

test('barre du bas : sans édition de l’Arène, mêmes onglets', () => {
  const { tabs, more } = splitBottomNav(views('home', 'inventory', 'tcg', 'shop', 'parties', 'stats'));
  assert.deepEqual(ids(tabs), ['home', 'inventory', 'shop', 'tcg']);
  assert.deepEqual(ids(more), ['parties', 'stats']);
});

test('barre du bas : cinq vues ou moins tiennent sans « Plus »', () => {
  const { tabs, more } = splitBottomNav(views('home', 'tcg', 'inventory', 'parties', 'shop'));
  assert.deepEqual(ids(tabs), ['home', 'inventory', 'shop', 'tcg', 'parties']);
  assert.deepEqual(more, []);
});

test('barre du bas : une vue épinglée absente laisse sa place à la suivante', () => {
  const { tabs } = splitBottomNav(views('home', 'inventory', 'arena', 'tcg', 'parties', 'stats', 'ascension'));
  assert.deepEqual(ids(tabs), ['home', 'inventory', 'tcg', 'arena']);
});
