import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ContainerBuilder } from 'discord.js';
import { FakePanelMessages, panelText } from '../../../../shared/discord/testing/fake-panel-messages';
import { LivePanel } from '../../../../shared/discord/live-panel';
import { BINGO_PLAY_BUTTON_ID } from '../constants/bingo.constants';
import { buildBingoBoard, numberGrid, playerRows, remainingNumbers, type BingoBoardView } from './bingo-board';

const NOW = new Date('2026-12-23T11:10:00Z');
const unix = (date: Date) => Math.floor(date.getTime() / 1000);
const textOf = (container: ContainerBuilder) => JSON.stringify(container.toJSON());

function openView(overrides: Partial<Extract<BingoBoardView, { phase: 'open' }>> = {}): Extract<BingoBoardView, { phase: 'open' }> {
  return {
    phase: 'open',
    guesses: [],
    guessers: [],
    bonusFound: [],
    bonusLeft: 5,
    lastGuesserId: null,
    cooldowns: new Map(),
    cooldownSeconds: 300,
    now: NOW,
    ...overrides,
  };
}

test('grille : les numéros joués disparaissent, les autres restent alignés sur 10 colonnes', () => {
  const grid = numberGrid([1, 15, 100]);
  const rows = grid.split('\n').slice(1, -1);
  assert.equal(rows.length, 10);
  assert.ok(rows.every((row) => row.length === 31), 'cellules de largeur fixe, 100 compris');
  assert.equal(rows[0], '  ·  2  3  4  5  6  7  8  9  10');
  assert.match(rows[1], /^ 11 12 13 14  · 16/);
  assert.equal(rows[9], ' 91 92 93 94 95 96 97 98 99   ·');
  assert.match(numberGrid([]), / 99 100\n/);
  assert.deepEqual(remainingNumbers([1, 15, 100]).length, 97);
});

test('une ligne par joueur, dans l’ordre d’arrivée, avec ses numéros', () => {
  assert.deepEqual(playerRows([12, 40, 7, 88], ['alice', 'bob', 'alice', 'carol']), [
    { userId: 'alice', numbers: [12, 7] },
    { userId: 'bob', numbers: [40] },
    { userId: 'carol', numbers: [88] },
  ]);
});

test('tableau ouvert : deux blocs collés, compteur, temps de recharge relatif et bouton Jouer', () => {
  const until = new Date(NOW.getTime() + 4 * 60_000);
  const [numbers, players] = buildBingoBoard(
    openView({
      guesses: [12, 40, 7],
      guessers: ['alice', 'bob', 'carol'],
      bonusFound: [40],
      bonusLeft: 4,
      lastGuesserId: 'carol',
      cooldowns: new Map([
        ['carol', until],
        ['alice', new Date(NOW.getTime() - 1000)],
      ]),
    }),
  );

  const top = textOf(numbers);
  assert.match(top, /97\/100 numéros restants/);
  assert.match(top, /5 min entre deux coups/);
  assert.match(top, /4\/5 bonus encore cachés/);
  assert.match(top, new RegExp(BINGO_PLAY_BUTTON_ID));
  assert.match(top, /Aléatoire/);
  assert.doesNotMatch(top, /Jouer un numéro/);

  const bottom = textOf(players);
  assert.match(bottom, /3 joueurs · 3 coups/);
  assert.match(bottom, /<@alice> · 12 — ✅ prêt/);
  assert.match(bottom, /<@bob> · 🎁40 — ✅ prêt/);
  assert.match(bottom, new RegExp(`<@carol> · 7 — ⏳ <t:${unix(until)}:R>`));
});

test('le dernier joueur, temps de recharge fini, attend qu’un autre joue', () => {
  const [, players] = buildBingoBoard(openView({ guesses: [3], guessers: ['alice'], lastGuesserId: 'alice', cooldownSeconds: 0 }));
  assert.match(textOf(players), /<@alice> · 3 — ⏸️ au tour d’un autre/);
});

test('tableau vide : invitation à jouer, sans temps de recharge affiché s’il vaut 0', () => {
  const [numbers, players] = buildBingoBoard(openView({ cooldownSeconds: 0 }));
  assert.match(textOf(numbers), /100\/100 numéros restants/);
  assert.doesNotMatch(textOf(numbers), /entre deux coups/);
  assert.match(textOf(players), /Personne n’a encore joué/);
});

test('fin de partie : gagnant en tête et mis en avant, nombre mystère surligné, plus de bouton', () => {
  const [numbers, players] = buildBingoBoard({
    phase: 'won',
    target: 77,
    winnerId: 'bob',
    guesses: [12, 40, 77],
    guessers: ['alice', 'carol', 'bob'],
    bonusFound: [],
  });
  const top = textOf(numbers);
  assert.match(top, /le nombre mystère était \*\*77\*\*/);
  assert.match(top, /2 participants repartent avec 5 fragments/);
  assert.doesNotMatch(top, new RegExp(BINGO_PLAY_BUTTON_ID));

  const lines = (players.toJSON().components[0] as { content: string }).content.split('\n');
  assert.equal(lines[1], '🏆 **<@bob>** · **🎯77**');
  assert.equal(lines[2], '<@alice> · 12');
});

test('expiration : le nombre est révélé, sans bouton', () => {
  const [numbers] = buildBingoBoard({ phase: 'expired', target: 5, guesses: [1, 2], guessers: ['a', 'b'], bonusFound: [] });
  assert.match(textOf(numbers), /personne n’a trouvé/);
  assert.match(textOf(numbers), /\*\*5\*\* · 2 numéros joués/);
  assert.doesNotMatch(textOf(numbers), new RegExp(BINGO_PLAY_BUTTON_ID));
});

test('partie pleine (99 coups, 60 joueurs) : sous la limite de 4 000 caractères de Discord', () => {
  const guesses = Array.from({ length: 99 }, (_, i) => i + 1);
  const guessers = guesses.map((_, i) => `1${String(i % 60).padStart(17, '0')}`);
  const cooldowns = new Map(guessers.map((id) => [id, new Date(NOW.getTime() + 60_000)]));
  for (const view of [
    openView({ guesses, guessers, cooldowns, lastGuesserId: guessers[98] }),
    { phase: 'won' as const, target: 99, winnerId: guessers[98], guesses, guessers, bonusFound: [3, 9] },
  ]) {
    const length = buildBingoBoard(view)
      .flatMap((c) => c.toJSON().components)
      .reduce((sum, c) => sum + ('content' in c ? String(c.content).length : 0), 0);
    assert.ok(length < 4000, `${view.phase} : ${length} caractères`);
  }
  const [, players] = buildBingoBoard(openView({ guesses, guessers, cooldowns }));
  assert.match(textOf(players), /… et 20 autres joueurs/);
});

test('rafale de coups : éditions regroupées, seul le dernier état est écrit, tableau recréé s’il a disparu', async () => {
  let now = 0;
  const messages = new FakePanelMessages();
  messages.existing.add('board');
  const recreated: string[] = [];
  const board = new LivePanel({
    messages,
    channelId: 'jeux',
    messageId: 'board',
    minIntervalMs: 1500,
    onRecreated: async (id) => void recreated.push(id),
    onError: (err) => assert.fail(String(err)),
    now: () => now,
    sleep: async (ms) => void (now += ms),
  });

  const played: number[] = [];
  const render = async () => buildBingoBoard(openView({ guesses: [...played], guessers: played.map(() => 'alice') }));
  const burst = [11, 22, 33, 44, 55].map((n) => {
    played.push(n);
    return board.refresh(render);
  });
  await Promise.all(burst);

  assert.equal(messages.edits.length, 2, 'une édition immédiate, puis une seule pour tout le reste de la rafale');
  assert.equal(now, 1500, 'la seconde attend l’intervalle minimal');
  assert.match(panelText(messages.edits.at(-1)!.panel), /95\/100 numéros restants/);

  messages.existing.delete('board');
  played.push(66);
  await board.refresh(render);
  assert.equal(messages.posts.length, 1);
  assert.deepEqual(messages.posts[0].options, { allowedMentions: { parse: [] } });
  assert.deepEqual(recreated, ['msg-1']);
  assert.match(panelText(messages.posts[0].panel), /94\/100 numéros restants/);
});
