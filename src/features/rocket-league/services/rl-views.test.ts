import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ContainerBuilder } from 'discord.js';
import { StoredTournament, TournamentReminder } from '../rocket-league.types';
import { MESSAGE_CONTENT_LIMIT, ReminderMessage, reminderMessages, tournamentComponents } from './rl-views';

const START = 1_797_400_000;
const COMPONENTS_V2_TEXT_LIMIT = 4000;

const snowflakes = (count: number, from = 0) =>
  Array.from({ length: count }, (_, i) => (1_234_567_890_123_456_000n + BigInt(from + i)).toString());

function stored(overrides: Partial<StoredTournament> = {}): StoredTournament {
  return {
    id: '1', key: 'k', startTime: START, title: '2v2 Soccar', mode: 'Soccar', teamSize: 2, secondChanceTime: START + 900,
    estimated: false, participants: [], secondChanceParticipants: [],
    announcementChannelId: null, announcementMessageId: null, announcedAt: null, remindedAt: null, secondChanceRemindedAt: null,
    ...overrides,
  };
}

const userMentionsIn = (content: string) => [...content.matchAll(/<@(\d+)>/g)].map((match) => match[1]);
const roleMentionsIn = (content: string) => [...content.matchAll(/<@&([\w-]+)>/g)].map((match) => match[1]);

function assertWellFormed(messages: ReminderMessage[], reminder: TournamentReminder) {
  for (const message of messages) {
    assert.ok(message.content.length <= MESSAGE_CONTENT_LIMIT, `${message.content.length} caractères`);
    assert.ok(message.userIds.length <= 100);
    assert.deepEqual(userMentionsIn(message.content), message.userIds);
  }
  assert.deepEqual(messages.flatMap((message) => message.userIds), reminder.userIds);
  const words = messages.flatMap((message) => message.content.split(/[\s\n]+/));
  for (const word of words.filter((w) => w.startsWith('<@'))) assert.match(word, /^<@(\d+|&[\w-]+)>$/);
}

test('rappel court : un seul message, rôle et inscrits à la suite de l en-tête', () => {
  const reminder: TournamentReminder = { entry: 'main', roleId: 'rl-role', userIds: ['111', '222'] };
  const messages = reminderMessages(stored(), reminder);
  assert.equal(messages.length, 1);
  assert.match(messages[0].content, /^⏰ \*\*2v2 Soccar\*\* commence/);
  assert.match(messages[0].content, /\n<@&rl-role> <@111> <@222>$/);
  assert.deepEqual(messages[0].roleIds, ['rl-role']);
  assert.deepEqual(messages[0].userIds, ['111', '222']);
});

test('100 inscrits aux identifiants de 19 chiffres : deux messages sous la limite, aucune mention coupée', () => {
  const reminder: TournamentReminder = { entry: 'main', roleId: 'rl-role', userIds: snowflakes(100) };
  const messages = reminderMessages(stored(), reminder);
  assert.equal(messages.length, 2);
  assertWellFormed(messages, reminder);
  assert.match(messages[0].content, /^⏰ \*\*2v2 Soccar\*\* commence/);
  assert.doesNotMatch(messages[1].content, /commence/);
  assert.deepEqual(roleMentionsIn(messages[0].content), ['rl-role']);
  assert.deepEqual(messages[0].roleIds, ['rl-role']);
  assert.deepEqual(messages[1].roleIds, []);
});

test('chaque message est rempli avant d ouvrir le suivant', () => {
  const reminder: TournamentReminder = { entry: 'main', roleId: null, userIds: snowflakes(400) };
  const messages = reminderMessages(stored(), reminder);
  assertWellFormed(messages, reminder);
  const totalLength = messages.reduce((sum, message) => sum + message.content.length, 0);
  assert.equal(messages.length, Math.ceil(totalLength / MESSAGE_CONTENT_LIMIT));
  messages.slice(0, -1).forEach((message, i) => {
    const next = `<@${messages[i + 1].userIds[0]}>`;
    assert.ok(message.content.length + 1 + next.length > MESSAGE_CONTENT_LIMIT);
  });
});

test('juste à la limite : un message tient pile à 2 000 caractères, un inscrit de plus en ouvre un second', () => {
  const header = reminderMessages(stored(), { entry: 'main', roleId: null, userIds: [] })[0].content;
  const mention = '<@1234567890123456789>';
  const room = MESSAGE_CONTENT_LIMIT - header.length - 1;
  const fitting = Math.floor((room + 1) / (mention.length + 1));
  const padding = room - (fitting * (mention.length + 1) - 1);
  const ids = [...snowflakes(fitting - 1), '1'.repeat(19 + padding)];

  const exact = reminderMessages(stored(), { entry: 'main', roleId: null, userIds: ids });
  assert.equal(exact.length, 1);
  assert.equal(exact[0].content.length, MESSAGE_CONTENT_LIMIT);

  const overflow = { entry: 'main' as const, roleId: null, userIds: [...ids, '9'.repeat(19)] };
  const split = reminderMessages(stored(), overflow);
  assert.equal(split.length, 2);
  assert.deepEqual(split[1].userIds, ['9'.repeat(19)]);
  assertWellFormed(split, overflow);
});

test('identifiants courts : jamais plus de 100 mentions autorisées par message', () => {
  const reminder: TournamentReminder = { entry: 'main', roleId: 'rl-role', userIds: Array.from({ length: 250 }, (_, i) => String(i)) };
  const messages = reminderMessages(stored(), reminder);
  assertWellFormed(messages, reminder);
  assert.deepEqual(messages.map((message) => message.userIds.length), [100, 100, 50]);
});

test('seconde chance : en-tête lisible dans le premier message seulement', () => {
  const reminder: TournamentReminder = { entry: 'secondChance', roleId: null, userIds: snowflakes(150) };
  const messages = reminderMessages(stored(), reminder);
  assertWellFormed(messages, reminder);
  assert.equal(messages.length, 2);
  assert.match(messages[0].content, /^🔁 \*\*2v2 Soccar\*\* : la seconde chance commence/);
  assert.doesNotMatch(messages[1].content, /seconde chance/);
});

test('tournoi de test : le rôle est affiché mais jamais autorisé, même découpé', () => {
  const reminder: TournamentReminder = { entry: 'main', roleId: 'rl-role', userIds: snowflakes(120) };
  const messages = reminderMessages(stored({ test: true, title: '[TEST] 2v2 Soccar' }), reminder);
  assertWellFormed(messages, reminder);
  assert.match(messages[0].content, /rôle est affiché mais pas notifié/);
  assert.match(messages[0].content, /<@&rl-role>/);
  assert.ok(messages.every((message) => message.roleIds.length === 0));
});

test('sans inscrit ni rôle : un seul message, sans ligne de mentions', () => {
  const messages = reminderMessages(stored(), { entry: 'main', roleId: null, userIds: [] });
  assert.equal(messages.length, 1);
  assert.deepEqual(messages[0].userIds, []);
  assert.doesNotMatch(messages[0].content, /<@/);
});

function announcementText(tournament: StoredTournament) {
  const [container] = tournamentComponents(tournament) as ContainerBuilder[];
  const json = container.toJSON() as { components: { content?: string }[] };
  return json.components.map((component) => component.content ?? '').join('');
}

test('annonce avec des centaines d inscrits : texte sous la limite des composants, total exact affiché', () => {
  const tournament = stored({
    estimated: true, test: true, fictiveSecondChance: true, title: `[TEST] ${'x'.repeat(100)}`,
    participants: snowflakes(300), secondChanceParticipants: snowflakes(300, 1000),
  });
  const text = announcementText(tournament);
  assert.ok(text.length <= COMPONENTS_V2_TEXT_LIMIT, `${text.length} caractères`);
  assert.match(text, /Tournoi principal \(300\) : (<@\d+> )+et \d+ autres/);
  assert.match(text, /Seconde chance \(300\) : (<@\d+> )+et \d+ autres/);
  for (const word of text.split(/\s+/).filter((w) => w.startsWith('<@'))) assert.match(word, /^<@\d+>$/);
});

test('annonce avec peu d inscrits : tous listés, sans mention de reste', () => {
  const text = announcementText(stored({ participants: ['111', '222'] }));
  assert.match(text, /Tournoi principal \(2\) : <@111> <@222>/);
  assert.doesNotMatch(text, /autres?$/m);
});
