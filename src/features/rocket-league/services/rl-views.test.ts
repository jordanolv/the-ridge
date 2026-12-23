import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ComponentType } from 'discord.js';
import { StoredTournament } from '../rocket-league.types';
import { announcementText, SESSION_LINE_MAX, tournamentComponents } from './rl-views';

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

const lines = (tournament: StoredTournament) => announcementText(tournament).split('\n');

test('une ligne par session : horaire, compteur et inscrits de chacune', () => {
  assert.equal(
    announcementText(stored({ announcementRoleId: '999', participants: ['a', 'b', 'c'], secondChanceParticipants: ['d'] })),
    [
      '<@&999> · 2v2 Soccar',
      `✅ Tournoi <t:${START}:t> · 3 inscrits : <@a>, <@b>, <@c>`,
      `🔁 Seconde chance <t:${SECOND}:t> · 1 inscrit : <@d>`,
    ].join('\n'),
  );
});

test('session vide : compteur à zéro et tiret', () => {
  assert.deepEqual(lines(stored()).slice(1), [
    `✅ Tournoi <t:${START}:t> · 0 inscrit : —`,
    `🔁 Seconde chance <t:${SECOND}:t> · 0 inscrit : —`,
  ]);
});

test('sans seconde chance, une seule ligne de session', () => {
  assert.equal(
    announcementText(stored({ title: '1v1 Hoops', secondChanceTime: null, participants: ['a'] })),
    `🏆 1v1 Hoops\n✅ Tournoi <t:${START}:t> · 1 inscrit : <@a>`,
  );
});

test('horaire estimé, seconde chance fictive et message de test restent signalés', () => {
  assert.equal(lines(stored({ estimated: true }))[0], '🏆 2v2 Soccar · ⚠️ horaire estimé');
  assert.deepEqual(
    lines(stored({ title: '[TEST] 2v2 Soccar', test: true, fictiveSecondChance: true, announcementRoleId: '999' })),
    [
      '<@&999> · [TEST] 2v2 Soccar · 🧪 test, rôle non notifié',
      `✅ Tournoi <t:${START}:t> · 0 inscrit : —`,
      `🔁 Seconde chance fictive <t:${SECOND}:t> · 0 inscrit : —`,
    ],
  );
});

test('beaucoup d inscrits sous la limite : tous nommés sur une seule ligne, dans l ordre d inscription', () => {
  const ids = snowflakes(20);
  const [, main] = lines(stored({ participants: ids }));
  assert.equal(main, `✅ Tournoi <t:${START}:t> · 20 inscrits : ${ids.map((id) => `<@${id}>`).join(', ')}`);
  assert.ok(main.length <= SESSION_LINE_MAX);
});

test('au-delà de 1024 caractères, la ligne est coupée entre deux mentions avec « … +N »', () => {
  const ids = snowflakes(300);
  const text = announcementText(stored({ participants: ids, secondChanceParticipants: snowflakes(300, 1000) }));
  const [, main, second] = text.split('\n');
  for (const line of [main, second]) {
    assert.ok(line.length <= SESSION_LINE_MAX, `${line.length} caractères`);
    const match = /^.* · 300 inscrits : ((?:<@\d+>, )*<@\d+>) … \+(\d+)$/.exec(line);
    assert.ok(match, line.slice(-60));
    const shown = match[1].split(', ').length;
    assert.equal(shown + Number(match[2]), 300);
    assert.ok(line.length + ', <@1234567890123456789>'.length > SESSION_LINE_MAX, 'une mention de plus aurait tenu');
  }
  assert.ok(main.includes(`<@${ids[0]}>, <@${ids[1]}>`));
  assert.ok(text.length < 4000, 'sous la limite de texte d un message Components V2');
});

test('heure fixe seulement : ni compte à rebours ni phrase de début, pas de titre ni de ligne vide', () => {
  for (const tournament of [stored(), stored({ secondChanceTime: null }), stored({ test: true, estimated: true })]) {
    assert.doesNotMatch(announcementText(tournament), /:R>|commence|début|^#|\n\n/im);
  }
});

test('le message ne contient que le texte et une rangée de boutons', () => {
  const [text, row] = tournamentComponents(stored()).map((component) => component.toJSON());
  assert.equal(text.type, ComponentType.TextDisplay);
  assert.equal(row.type, ComponentType.ActionRow);
  assert.equal(tournamentComponents(stored()).length, 2);
});
