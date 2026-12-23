import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_GAMES_HUB_SETTINGS, type HubActivity } from '../games-hub.types';
import { hubChannelName } from './games-hub-channel-name';
import { sanitizeChannelName } from './games-hub-channel-name.format';

const NOON = new Date('2026-12-23T11:00:00Z');
const ORIGINAL = '🕹️・jeux';
const name = (activity: Partial<HubActivity>, now = NOON) =>
  hubChannelName({ live: [], upcoming: [], ...activity }, DEFAULT_GAMES_HUB_SETTINGS, ORIGINAL, now);

test('nom de salon textuel : minuscules, pas d’espace ni de « / », emoji et accents conservés', () => {
  assert.equal(sanitizeChannelName('🕹️・Bingo 12/100'), '🕹️・bingo-12-100');
  assert.equal(sanitizeChannelName('  Juste   Prix !! '), 'juste-prix');
  assert.equal(sanitizeChannelName("L'Énigme — « du jour »"), 'l-énigme-du-jour');
  assert.equal(sanitizeChannelName('🕹️・-bingo-'), '🕹️・bingo');
  assert.equal(sanitizeChannelName('a--b__c'), 'a-b__c');
  assert.equal(sanitizeChannelName('x'.repeat(150)).length, 100);
  assert.equal(sanitizeChannelName('a'.repeat(99) + ' b'), 'a'.repeat(99));
  assert.equal(sanitizeChannelName('🕹️'.repeat(60)).length <= 100, true);
});

test('le nom produit est déjà sous forme canonique : le normaliser à nouveau ne change rien', () => {
  for (const raw of ['🕹️・bingo-12-sur-100', '🕹️・énigme-3-gagnants', '🕹️・juste-prix-à-12h30']) {
    assert.equal(sanitizeChannelName(raw), raw);
  }
});

test('progression par jeu', () => {
  assert.equal(name({ live: [{ game: 'bingo', played: 12, total: 100 }] }).name, '🕹️・bingo-12-sur-100');
  assert.equal(name({ live: [{ game: 'avalanche', phase: 'registration', players: 1 }] }).name, '🕹️・avalanche-1-inscrit');
  assert.equal(name({ live: [{ game: 'avalanche', phase: 'registration', players: 8 }] }).name, '🕹️・avalanche-8-inscrits');
  assert.equal(name({ live: [{ game: 'avalanche', phase: 'elimination', survivors: 3, players: 10 }] }).name, '🕹️・avalanche-3-sur-10');
  assert.equal(name({ live: [{ game: 'justePrix', players: 0 }] }).name, '🕹️・juste-prix-0-joueur');
  assert.equal(name({ live: [{ game: 'enigme', solvers: 4 }] }).name, '🕹️・énigme-4-gagnants');
});

test('sans jeu en cours : le prochain du jour avec son heure, sinon le nom au repos', () => {
  const morning = new Date('2026-12-23T08:00:00Z');
  const upcoming = [
    { game: 'enigme' as const, at: new Date('2026-12-23T12:00:00Z') },
    { game: 'bingo' as const, at: new Date('2026-12-23T11:00:00Z') },
  ];
  assert.deepEqual(name({ upcoming }, morning), { key: 'upcoming:bingo', name: '🕹️・bingo-à-12h' });
  assert.equal(name({ upcoming }, new Date('2026-12-23T11:30:00Z')).name, '🕹️・énigme-à-13h');
  assert.equal(name({ upcoming: [{ game: 'justePrix', at: new Date('2026-12-23T11:30:00Z') }] }, morning).name, '🕹️・juste-prix-à-12h30');
  assert.deepEqual(name({ upcoming }, new Date('2026-12-23T13:00:00Z')), { key: 'idle', name: '🕹️・jeux' });
});

test('la clé change avec le jeu et la phase, pas avec la progression', () => {
  const key = (activity: Partial<HubActivity>) => name(activity).key;
  assert.equal(key({ live: [{ game: 'bingo', played: 1, total: 100 }] }), key({ live: [{ game: 'bingo', played: 50, total: 100 }] }));
  assert.notEqual(
    key({ live: [{ game: 'avalanche', phase: 'registration', players: 5 }] }),
    key({ live: [{ game: 'avalanche', phase: 'elimination', survivors: 5, players: 5 }] }),
  );
});

test('format personnalisé : placeholders remplacés puis nettoyés, repli sur le nom au repos si vide', () => {
  const settings = { idleName: 'Salle de Jeux', nameTemplate: '🎮 {jeu} / {progression}' };
  const activity = { live: [{ game: 'bingo' as const, played: 3, total: 100 }], upcoming: [] };
  assert.equal(hubChannelName(activity, settings, ORIGINAL, NOON).name, '🎮-bingo-3-sur-100');
  assert.equal(hubChannelName({ live: [], upcoming: [] }, settings, ORIGINAL, NOON).name, 'salle-de-jeux');
  assert.equal(hubChannelName(activity, { ...settings, nameTemplate: ' / ' }, ORIGINAL, NOON).name, 'salle-de-jeux');
});

test('nom sans jeu vide : le salon reprend son nom d’origine, tel quel', () => {
  const settings = { idleName: '', nameTemplate: '🕹️・{jeu}-{progression}' };
  assert.equal(hubChannelName({ live: [], upcoming: [] }, settings, '🎲・salle-des-jeux', NOON).name, '🎲・salle-des-jeux');
});

test('caractères de contrôle et de direction du texte retirés, emoji composés conservés', () => {
  assert.equal(sanitizeChannelName('bingo\u202E\u2066-12\u0007\u200F'), 'bingo-12');
  assert.equal(sanitizeChannelName('👨\u200D👩\u200D👧・jeux'), '👨\u200D👩\u200D👧・jeux');
  assert.equal(sanitizeChannelName('🕹️・jeux'), '🕹\uFE0F・jeux');
});
