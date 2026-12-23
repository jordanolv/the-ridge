import { afterEach, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { DiscordAPIError, RESTJSONErrorCodes, type Message, type ModalSubmitInteraction } from 'discord.js';
import type { BotClient } from '../../../../bot/client';
import { LivePanel, type PanelRender } from '../../../../shared/discord/live-panel';
import { LogService } from '../../../../shared/logs/logs.service';
import { UserService } from '../../../user/services/user.service';
import type { IBingoStateDoc } from '../models/bingo-state.model';
import { BingoRepository } from '../repositories/bingo.repository';
import { rejectionOf } from './bingo-rules';
import { BingoService } from './bingo.service';

const THREAD = 'salon-jeux';
const TARGET = 77;

interface FakeBingo {
  activeThreadId: string;
  activeTarget: number;
  activeStartedAt: Date;
  activeLastGuesserId?: string;
  activeWinnerId?: string;
  activeGuesses: number[];
  activeGuessers: string[];
  activeBonusNumbers: number[];
  activeCooldownUntil: Map<string, Date>;
}

interface Played {
  deleted: boolean;
  deleteCalls: number;
  reactions: string[];
}

let bingo: FakeBingo;
let attempts: Map<string, number>;
let notices: string[];
let warnings: string[];
let refreshes: number;
let lastRender: PanelRender | null;
let cooldownSeconds: number;
let denyDelete: boolean;

const snapshot = () => structuredClone(bingo) as unknown as IBingoStateDoc;

function newGame(): void {
  bingo = {
    activeThreadId: THREAD,
    activeTarget: TARGET,
    activeStartedAt: new Date(),
    activeGuesses: [],
    activeGuessers: [],
    activeBonusNumbers: [],
    activeCooldownUntil: new Map(),
  };
  (BingoService as unknown as { newGame(): void }).newGame();
}

const permissionError = () =>
  new DiscordAPIError({ code: 50013, message: 'Missing Permissions' }, RESTJSONErrorCodes.MissingPermissions, 403, 'DELETE', '/messages', { body: undefined });

async function send(userId: string, content: string, channelId = THREAD): Promise<Played> {
  const played: Played = { deleted: false, deleteCalls: 0, reactions: [] };
  const message = {
    author: { id: userId, bot: false },
    inGuild: () => true,
    content,
    channelId,
    channel: {
      id: channelId,
      send: async (options: { content: string }) => {
        notices.push(options.content);
        return { delete: async () => undefined };
      },
    },
    delete: async () => {
      played.deleteCalls++;
      if (denyDelete) throw permissionError();
      played.deleted = true;
    },
    react: async (emoji: string) => void played.reactions.push(emoji),
  } as unknown as Message;
  await BingoService.handleMessage(message, {} as BotClient);
  return played;
}

beforeEach(() => {
  attempts = new Map();
  notices = [];
  warnings = [];
  refreshes = 0;
  lastRender = null;
  cooldownSeconds = 0;
  denyDelete = false;
  newGame();
  mock.method(BingoRepository, 'get', async () => snapshot());
  mock.method(BingoRepository, 'registerGuess', async (userId: string, num: number, now: Date, until: Date, winning: boolean) => {
    if (bingo.activeWinnerId || rejectionOf(bingo, userId, num, now)) return null;
    if (winning) bingo.activeWinnerId = userId;
    const firstOfGame = !bingo.activeGuessers.includes(userId);
    bingo.activeLastGuesserId = userId;
    bingo.activeGuesses.push(num);
    bingo.activeGuessers.push(userId);
    bingo.activeCooldownUntil.set(userId, until);
    return { state: snapshot(), firstOfGame };
  });
  mock.method(BingoService, 'cooldownSeconds', async () => cooldownSeconds);
  mock.method(LivePanel.prototype, 'refresh', async (render: PanelRender) => {
    refreshes++;
    lastRender = render;
  });
  mock.method(LogService, 'warning', async (text: string) => void warnings.push(text));
  mock.method(UserService, 'recordArcadeAttempt', async (userId: string, game: string) => {
    assert.equal(game, 'bingo');
    attempts.set(userId, (attempts.get(userId) ?? 0) + 1);
  });
});

afterEach(() => mock.restoreAll());

test('cinq propositions du même joueur dans une partie ne comptent qu’une partie jouée', async () => {
  const turns: [string, number][] = [
    ['alice', 1], ['bob', 2], ['alice', 3], ['bob', 4], ['alice', 5],
    ['bob', 6], ['alice', 7], ['bob', 8], ['alice', 9],
  ];
  for (const [userId, num] of turns) await send(userId, String(num));

  assert.equal(bingo.activeGuessers.filter(id => id === 'alice').length, 5);
  assert.equal(bingo.activeGuesses.length, 9);
  assert.deepEqual(Object.fromEntries(attempts), { alice: 1, bob: 1 });
});

test('une nouvelle partie recompte le joueur une fois', async () => {
  await send('alice', '10');
  await send('bob', '11');
  await send('alice', '12');
  newGame();
  await send('alice', '10');
  await send('bob', '11');
  await send('alice', '12');

  assert.deepEqual(Object.fromEntries(attempts), { alice: 2, bob: 2 });
});

test('deux premiers messages du même joueur traités en même temps ne comptent qu’une partie', async () => {
  await Promise.all([send('alice', '21'), send('alice', '22')]);

  assert.equal(bingo.activeGuessers.filter(id => id === 'alice').length, 1, 'le second est refusé : pas deux coups d’affilée');
  assert.deepEqual(Object.fromEntries(attempts), { alice: 1 });
});

test('chaque saisie de jeu est supprimée, valide ou non ; le tableau est rafraîchi pour chaque coup valide', async () => {
  const valid = await send('alice', '12');
  const twice = await send('alice', '13');
  const taken = await send('bob', '12');
  const outOfRange = await send('bob', '250');

  for (const played of [valid, twice, taken, outOfRange]) assert.equal(played.deleted, true);
  assert.deepEqual(bingo.activeGuesses, [12]);
  assert.equal(refreshes, 1);
  assert.deepEqual(Object.fromEntries(attempts), { alice: 1 });
  assert.deepEqual(valid.reactions, [], 'plus de réaction : le tableau fait foi');
});

test('les messages hors jeu ne sont pas touchés', async () => {
  const chat = await send('alice', 'bien joué tout le monde');
  const elsewhere = await send('alice', '12', 'autre-salon');
  newGame();
  bingo.activeThreadId = '';
  const noGame = await send('alice', '12');

  for (const played of [chat, elsewhere, noGame]) assert.equal(played.deleteCalls, 0);
  assert.deepEqual(notices, []);
});

test('erreurs signalées par une courte réponse, une seule par joueur dans la fenêtre', async () => {
  await send('alice', '12');
  await send('bob', '12');
  await send('bob', '12');
  await send('bob', '0');

  assert.equal(notices.length, 1);
  assert.match(notices[0], /^<@bob> 🔁 Le \*\*12\*\* est déjà sorti/);
});

test('une saisie refusée ne consomme pas le temps de recharge', async () => {
  cooldownSeconds = 300;
  await send('alice', '12');
  await send('bob', '12');
  await send('bob', 'x');
  await send('bob', '13');

  assert.deepEqual(bingo.activeGuesses, [12, 13]);
  assert.ok(bingo.activeCooldownUntil.get('bob')!.getTime() > Date.now());
});

test('un coup joué trop tôt est supprimé sans pénalité, avec le prochain coup en horodatage relatif', async () => {
  cooldownSeconds = 300;
  await send('alice', '12');
  await send('bob', '40');
  const early = await send('alice', '13');

  assert.equal(early.deleted, true);
  assert.deepEqual(bingo.activeGuesses, [12, 40]);
  const until = Math.floor(bingo.activeCooldownUntil.get('alice')!.getTime() / 1000);
  assert.equal(notices.at(-1), `<@alice> ⏳ Prochain coup <t:${until}:R>.`);
});

test('sans « Gérer les messages » : le jeu continue, une seule alerte admin, plus d’essai de suppression', async () => {
  denyDelete = true;
  const first = await send('alice', '12');
  const second = await send('bob', '13');
  const third = await send('alice', '14');

  assert.equal(first.deleteCalls, 1);
  assert.equal(second.deleteCalls + third.deleteCalls, 0);
  assert.deepEqual(bingo.activeGuesses, [12, 13, 14]);
  assert.equal(warnings.filter(w => w.includes('Gérer les messages')).length, 1);
  assert.deepEqual(first.reactions, ['❌'], 'le message reste : il garde une réaction');
});

test('partie gagnée, récompenses en cours : plus aucun coup accepté', async () => {
  bingo.activeWinnerId = 'carol';
  const late = await send('alice', '12');

  assert.equal(late.deleteCalls, 0);
  assert.deepEqual(bingo.activeGuesses, []);
  assert.equal(refreshes, 0);
  assert.deepEqual(notices, []);
});

test('après minuit, avant l’expiration : ni coup accepté ni tableau reposté', async () => {
  await send('alice', '12');
  assert.ok(lastRender);
  assert.ok(await lastRender!(), 'le jour même, le tableau se rafraîchit');

  bingo.activeStartedAt = new Date(Date.now() - 36 * 3600_000);
  assert.equal(await lastRender!(), null, 'un rafraîchissement en attente ne recrée rien dans le salon vidé');
  const afterMidnight = await send('bob', '13');
  assert.equal(afterMidnight.deleteCalls, 0);
  assert.deepEqual(bingo.activeGuesses, [12]);
});

test('formulaire : le joueur a toujours une réponse, même si le coup plante', async () => {
  mock.method(BingoService, 'play', async () => {
    throw new Error('Mongo indisponible');
  });
  mock.method(LogService, 'error', async () => {});
  const replies: string[] = [];
  const interaction = {
    user: { id: 'alice' },
    client: {},
    fields: { getTextInputValue: () => '42' },
    deferReply: async () => undefined,
    editReply: async ({ content }: { content: string }) => void replies.push(content),
  } as unknown as ModalSubmitInteraction;

  await BingoService.handleModal(interaction);
  assert.equal(replies.length, 1);
  assert.match(replies[0], /erreur/);
});
