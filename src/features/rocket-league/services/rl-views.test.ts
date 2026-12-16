import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ContainerBuilder } from 'discord.js';
import { StoredTournament } from '../rocket-league.types';
import { tournamentComponents } from './rl-views';

const START = 1_797_400_000;
const COMPONENTS_V2_TEXT_LIMIT = 4000;

const snowflakes = (count: number, from = 0) =>
  Array.from({ length: count }, (_, i) => (1_234_567_890_123_456_000n + BigInt(from + i)).toString());

function stored(overrides: Partial<StoredTournament> = {}): StoredTournament {
  return {
    id: '1', key: 'k', startTime: START, title: '2v2 Soccar', mode: 'Soccar', teamSize: 2, secondChanceTime: START + 900,
    estimated: false, participants: [], secondChanceParticipants: [],
    announcementChannelId: null, announcementMessageId: null, announcementRoleId: null, announcedAt: null,
    ...overrides,
  };
}

function announcementText(tournament: StoredTournament) {
  const [container] = tournamentComponents(tournament) as ContainerBuilder[];
  const json = container.toJSON() as { components: { content?: string }[] };
  return json.components.map((component) => component.content ?? '').join('');
}

test('annonce avec des centaines d inscrits : texte sous la limite des composants, total exact affiché', () => {
  const tournament = stored({
    estimated: true, test: true, fictiveSecondChance: true, title: `[TEST] ${'x'.repeat(100)}`,
    announcementRoleId: snowflakes(1, 5000)[0], participants: snowflakes(300), secondChanceParticipants: snowflakes(300, 1000),
  });
  const text = announcementText(tournament);
  assert.ok(text.length <= COMPONENTS_V2_TEXT_LIMIT, `${text.length} caractères`);
  assert.match(text, /Tournoi principal \(300\) : (<@\d+> )+et \d+ autres/);
  assert.match(text, /Seconde chance \(300\) : (<@\d+> )+et \d+ autres/);
  for (const word of text.split(/\s+/).filter((w) => w.startsWith('<@'))) assert.match(word, /^<@&?\d+>$/);
});

test('annonce avec peu d inscrits : tous listés, sans mention de reste', () => {
  const text = announcementText(stored({ participants: ['111', '222'] }));
  assert.match(text, /Tournoi principal \(2\) : <@111> <@222>/);
  assert.doesNotMatch(text, /autres?$/m);
});

test('annonce : le rôle configuré est mentionné, la note de test précise qu il n est pas notifié', () => {
  assert.match(announcementText(stored({ announcementRoleId: '999' })), /📣 <@&999>/);
  assert.doesNotMatch(announcementText(stored({ announcementRoleId: '999' })), /pas notifié/);
  assert.match(announcementText(stored({ announcementRoleId: '999', test: true })), /rôle est affiché mais pas notifié/);
  assert.doesNotMatch(announcementText(stored()), /<@&/);
});
