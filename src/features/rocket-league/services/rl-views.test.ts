import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ComponentType } from 'discord.js';
import { StoredTournament } from '../rocket-league.types';
import { announcementText, tournamentComponents } from './rl-views';

const START = 1_797_400_000;
const SECOND = START + 900;

const snowflakes = (count: number, from = 0) =>
  Array.from({ length: count }, (_, i) => (1_234_567_890_123_456_000n + BigInt(from + i)).toString());

function stored(overrides: Partial<StoredTournament> = {}): StoredTournament {
  return {
    id: '1', key: 'k', startTime: START, title: '2v2 Soccar', mode: 'Soccar', teamSize: 2, secondChanceTime: SECOND,
    estimated: false, participants: [], secondChanceParticipants: [],
    announcementChannelId: null, announcementMessageId: null, announcementRoleId: null, announcedAt: null,
    ...overrides,
  };
}

test('annonce compacte avec seconde chance : rôle, format, heure locale, puis compteurs', () => {
  assert.equal(
    announcementText(stored({ announcementRoleId: '999', participants: ['a', 'b', 'c'], secondChanceParticipants: ['d'] })),
    `<@&999> · 2v2 Soccar · <t:${START}:t>\n3 inscrits · Seconde chance <t:${SECOND}:t> (1 inscrit)`,
  );
});

test('annonce compacte sans seconde chance ni rôle', () => {
  assert.equal(
    announcementText(stored({ title: '1v1 Hoops', secondChanceTime: null, participants: ['a'] })),
    `🏆 1v1 Hoops · <t:${START}:t>\n1 inscrit`,
  );
});

test('horaire estimé et message de test signalés sans ajouter de ligne', () => {
  assert.equal(
    announcementText(stored({ estimated: true })),
    `🏆 2v2 Soccar · <t:${START}:t> · ⚠️ horaire estimé\n0 inscrit · Seconde chance <t:${SECOND}:t> (0 inscrit)`,
  );
  assert.equal(
    announcementText(stored({ title: '[TEST] 2v2 Soccar', test: true, fictiveSecondChance: true, announcementRoleId: '999' })),
    `<@&999> · [TEST] 2v2 Soccar · <t:${START}:t>\n0 inscrit · Seconde chance fictive <t:${SECOND}:t> (0 inscrit) · 🧪 test, rôle non notifié`,
  );
});

test('deux lignes quel que soit le nombre d inscrits : ni liste ni mention de membre', () => {
  const crowded = announcementText(stored({
    announcementRoleId: '999', estimated: true, participants: snowflakes(300), secondChanceParticipants: snowflakes(300, 1000),
  }));
  assert.equal(crowded.split('\n').length, 2);
  assert.match(crowded, /\n300 inscrits · Seconde chance <t:\d+:t> \(300 inscrits\)$/);
  assert.doesNotMatch(crowded, /<@\d/);
  assert.ok(crowded.length < 160, `${crowded.length} caractères`);
});

test('heure fixe seulement : ni compte à rebours ni phrase de début, pas de titre ni de ligne vide', () => {
  for (const tournament of [stored(), stored({ secondChanceTime: null }), stored({ test: true, estimated: true })]) {
    const text = announcementText(tournament);
    assert.doesNotMatch(text, /:R>|commence|début|^#|\n\n/im);
    assert.equal(text.split('\n').length, 2);
  }
});

test('le message ne contient que le texte et une rangée de boutons', () => {
  const [text, row] = tournamentComponents(stored()).map((component) => component.toJSON());
  assert.equal(text.type, ComponentType.TextDisplay);
  assert.equal(row.type, ComponentType.ActionRow);
  assert.equal(tournamentComponents(stored()).length, 2);
});
