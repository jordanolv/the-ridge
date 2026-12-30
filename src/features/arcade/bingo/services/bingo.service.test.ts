import { afterEach, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { ContainerBuilder, DiscordAPIError, MessageFlags, MessageFlagsBitField, RESTJSONErrorCodes, type ButtonInteraction, type Message } from 'discord.js';
import type { BotClient } from '../../../../bot/client';
import { LivePanel, type PanelRender } from '../../../../shared/discord/live-panel';
import { LogService } from '../../../../shared/logs/logs.service';
import { UserService } from '../../../user/services/user.service';
import type { IBingoStateDoc } from '../models/bingo-state.model';
import { BingoRepository } from '../repositories/bingo.repository';
import { rejectionOf } from './bingo-rules';
import { BingoService } from './bingo.service';
import { GamesForumService } from '../../../discord/services/games-forum.service';
import { memoryPayouts } from '../testing/bingo-payouts-fake';
import { BINGO_PARTICIPATION_FRAGMENTS, BINGO_REWARD } from '../constants/bingo.constants';

const THREAD = 'salon-jeux';
const TARGET = 77;

interface FakeBingo {
  activeThreadId: string;
  activeTarget: number;
  activeStartedAt: Date;
  activeLastGuesserId?: string;
  activeWinnerId?: string;
  activeSettleUntil?: Date;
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

afterEach(() => {
  mock.timers.reset();
  mock.restoreAll();
  const retry = (BingoService as unknown as { winRetry: ReturnType<typeof setTimeout> | null }).winRetry;
  if (retry) clearTimeout(retry);
  (BingoService as unknown as { winRetry: null }).winRetry = null;
});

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

interface Clicked {
  replies: string[];
  deferred: boolean;
  deleted: number;
}

const replyText = (components: ContainerBuilder[]) =>
  (components[0]!.toJSON().components[0] as { content: string }).content.split('\n-# Ce message s’efface')[0]!;

async function click(userId: string): Promise<Clicked> {
  const clicked: Clicked = { replies: [], deferred: false, deleted: 0 };
  const interaction = {
    user: { id: userId },
    client: {},
    deferred: false,
    replied: false,
    message: { id: 'tableau', flags: new MessageFlagsBitField(0) },
    isButton: () => true,
    deferReply: async ({ flags }: { flags: number }) => {
      assert.equal(flags, MessageFlags.Ephemeral);
      clicked.deferred = true;
      interaction.deferred = true;
    },
    deferUpdate: async () => assert.fail('le tableau public n’est jamais modifié par une réponse'),
    update: async () => assert.fail('le tableau public n’est jamais modifié par une réponse'),
    editReply: async ({ components }: { components: ContainerBuilder[] }) => {
      assert.equal(clicked.deferred, true, 'réponse éphémère différée avant tout accès à la base');
      clicked.replies.push(replyText(components));
    },
    deleteReply: async () => {
      clicked.deleted++;
    },
  };
  await BingoService.handleButton(interaction as unknown as ButtonInteraction);
  return clicked;
}

test('« Aléatoire » : la réponse éphémère s’efface au bout de 10 s, le tableau public reste', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  cooldownSeconds = 300;
  bingo.activeGuesses = [1, 2, 3];
  bingo.activeGuessers = ['bob', 'carol', 'bob'];
  bingo.activeLastGuesserId = 'bob';
  mock.method(Math, 'random', () => 0);

  const clicked = await click('alice');
  t.mock.timers.tick(9_999);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(clicked.deleted, 0);
  t.mock.timers.tick(1);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(clicked.deleted, 1);
});

test('« Aléatoire » joue tout de suite un numéro restant pour celui qui clique', async () => {
  cooldownSeconds = 300;
  bingo.activeGuesses = [1, 2, 3];
  bingo.activeGuessers = ['bob', 'carol', 'bob'];
  bingo.activeLastGuesserId = 'bob';
  mock.method(Math, 'random', () => 0);

  const clicked = await click('alice');

  assert.deepEqual(bingo.activeGuesses, [1, 2, 3, 4]);
  assert.equal(bingo.activeGuessers.at(-1), 'alice');
  assert.equal(bingo.activeLastGuesserId, 'alice');
  const until = Math.floor(bingo.activeCooldownUntil.get('alice')!.getTime() / 1000);
  assert.deepEqual(clicked.replies, [`🎲 Tu as joué le **4** : ce n’est pas le nombre mystère. Prochain coup <t:${until}:R>.`]);
  assert.equal(attempts.get('alice'), 1);
  assert.equal(refreshes, 1);
});

test('« Aléatoire » pendant le temps de recharge : seulement le temps restant, aucun coup', async () => {
  cooldownSeconds = 300;
  await click('alice');
  await click('bob');
  const until = bingo.activeCooldownUntil.get('alice')!;
  const played = [...bingo.activeGuesses];

  const early = await click('alice');

  assert.deepEqual(early.replies, [`⏳ Prochain coup <t:${Math.floor(until.getTime() / 1000)}:R>.`]);
  assert.deepEqual(bingo.activeGuesses, played);
  assert.equal(bingo.activeCooldownUntil.get('alice')!.getTime(), until.getTime(), 'le temps de recharge n’est pas relancé');
});

test('« Aléatoire » deux fois d’affilée : refusé sans coup', async () => {
  await click('alice');
  const again = await click('alice');

  assert.equal(again.replies.length, 1);
  assert.match(again.replies[0], /Pas deux coups d’affilée/);
  assert.equal(bingo.activeGuesses.length, 1);
});

test('« Aléatoire » sur le nombre mystère : victoire par le même chemin qu’une saisie', async () => {
  bingo.activeGuesses = Array.from({ length: 100 }, (_, i) => i + 1).filter((n) => n !== TARGET);
  const handleWin = mock.method(BingoService as unknown as { handleWin(): Promise<string> }, 'handleWin', async () => '+40 récompenses');

  const clicked = await click('alice');

  assert.equal(bingo.activeWinnerId, 'alice');
  assert.equal(handleWin.mock.callCount(), 1);
  assert.deepEqual(clicked.replies, [`🎲 Tu as joué le **${TARGET}** : 🎉 **BINGO !** C’était le nombre mystère : +40 récompenses`]);
});

test('« Aléatoire » : un numéro pris au même instant par un autre joueur est retiré parmi ceux qui restent', async () => {
  mock.method(Math, 'random', () => 0);
  const register = BingoRepository.registerGuess;
  let stolen = false;
  mock.method(BingoRepository, 'registerGuess', async (userId: string, num: number, now: Date, until: Date, winning: boolean) => {
    if (!stolen) {
      stolen = true;
      bingo.activeGuesses.push(num);
      bingo.activeGuessers.push('bob');
      bingo.activeLastGuesserId = 'bob';
    }
    return register(userId, num, now, until, winning);
  });

  const clicked = await click('alice');

  assert.deepEqual(bingo.activeGuesses, [1, 2]);
  assert.deepEqual(clicked.replies, ['🎲 Tu as joué le **2** : ce n’est pas le nombre mystère. Prochain coup dès qu’un autre joueur a tenté sa chance.']);
});

test('« Aléatoire » : le joueur a toujours une réponse, même si le coup plante', async () => {
  mock.method(BingoService, 'playRandom', async () => {
    throw new Error('Mongo indisponible');
  });
  mock.method(LogService, 'error', async () => {});

  const clicked = await click('alice');

  assert.equal(clicked.replies.length, 1);
  assert.match(clicked.replies[0], /erreur/);
});

test('« Aléatoire » : base injoignable avant même le tirage, le joueur a quand même une réponse', async () => {
  mock.method(BingoRepository, 'get', async () => {
    throw new Error('Mongo indisponible');
  });
  mock.method(LogService, 'error', async () => {});

  const clicked = await click('alice');

  assert.equal(clicked.replies.length, 1);
  assert.match(clicked.replies[0], /erreur/);
});

test('« Aléatoire » : trois tirages pris par d’autres joueurs, invitation à recliquer sans coup joué', async () => {
  let stolen = 0;
  mock.method(BingoRepository, 'registerGuess', async (_userId: string, num: number) => {
    stolen++;
    bingo.activeGuesses.push(num);
    bingo.activeGuessers.push(`rival-${stolen}`);
    return null;
  });

  const clicked = await click('alice');

  assert.equal(stolen, 3);
  assert.equal(bingo.activeGuessers.includes('alice'), false);
  assert.equal(bingo.activeCooldownUntil.has('alice'), false);
  assert.deepEqual(clicked.replies, ['🎲 Trop de monde en même temps : tous mes tirages ont été pris, reclique !']);
});

test('« Aléatoire » sur un bingo terminé : réponse éphémère, rien de joué', async () => {
  bingo.activeWinnerId = 'carol';

  const clicked = await click('alice');

  assert.deepEqual(clicked.replies, ['Le bingo est terminé.']);
  assert.deepEqual(bingo.activeGuesses, []);
});

function settlementWorld(payouts: ReturnType<typeof memoryPayouts>) {
  const cleared: Date[] = [];
  mock.method(BingoService as unknown as { winPayouts(): unknown }, 'winPayouts', () => payouts.payouts);
  mock.method(BingoRepository, 'claimSettlement', async (startedAt: Date, now: Date, until: Date) => {
    await new Promise(resolve => setImmediate(resolve));
    if (!bingo.activeWinnerId || bingo.activeStartedAt.getTime() !== startedAt.getTime()) return false;
    if (bingo.activeSettleUntil && bingo.activeSettleUntil > now) return false;
    bingo.activeSettleUntil = until;
    return true;
  });
  mock.method(BingoRepository, 'releaseSettlement', async (_startedAt: Date, until: Date) => {
    if (bingo.activeSettleUntil?.getTime() === until.getTime()) bingo.activeSettleUntil = undefined;
  });
  mock.method(BingoRepository, 'clearActive', async (startedAt?: Date) => {
    if (startedAt && startedAt.getTime() !== bingo.activeStartedAt.getTime()) return;
    cleared.push(startedAt!);
    bingo.activeWinnerId = undefined;
    bingo.activeThreadId = undefined as unknown as string;
    bingo.activeSettleUntil = undefined;
  });
  mock.method(LivePanel.prototype, 'finish', async () => undefined);
  mock.method(GamesForumService, 'deleteAnnounce', async () => undefined);
  mock.method(LogService, 'success', async () => undefined);
  const client = { channels: { fetch: async () => null } } as unknown as BotClient;
  return { client, cleared };
}

const assertWinPaidOnce = (w: ReturnType<typeof memoryPayouts>) => {
  assert.deepEqual(Object.fromEntries(w.wins), { alice: 1 });
  assert.equal(w.money.get('alice'), BINGO_REWARD.money + BINGO_REWARD.expeditions * 10);
  assert.deepEqual(Object.fromEntries(w.fragments), { bob: BINGO_PARTICIPATION_FRAGMENTS });
  assert.deepEqual(w.results, ['alice']);
  assert.equal(w.games(), 1);
};

test('victoire interrompue pendant le versement : la partie reste fermée, le redémarrage verse le reste une seule fois', async () => {
  const payouts = memoryPayouts({ step: 'expeditions', times: 1 });
  const world = settlementWorld(payouts);
  await BingoService.play(world.client, 'bob', 12);
  await assert.rejects(BingoService.play(world.client, 'alice', TARGET), /expeditions/);

  assert.equal(bingo.activeWinnerId, 'alice', 'victoire gardée, aucun autre coup accepté');
  assert.equal(world.cleared.length, 0);
  assert.deepEqual(await BingoService.play(world.client, 'bob', 13), { kind: 'inactive' });

  assert.equal(bingo.activeSettleUntil, undefined, 'le versement en échec rend son bail');
  await BingoService.rehydrate(world.client);
  assertWinPaidOnce(payouts);
  assert.equal(world.cleared.length, 1);
  assert.equal(bingo.activeWinnerId, undefined);
});

test('reprises simultanées d’une victoire en attente (démarrage, minuit, nouvel essai) : un seul versement', async () => {
  const payouts = memoryPayouts();
  const world = settlementWorld(payouts);
  bingo.activeGuessers = ['bob', 'alice'];
  bingo.activeGuesses = [12, TARGET];
  bingo.activeWinnerId = 'alice';

  await Promise.all([BingoService.rehydrate(world.client), BingoService.expire(world.client, snapshot()), BingoService.rehydrate(world.client)]);
  assertWinPaidOnce(payouts);
  assert.equal(world.cleared.length, 1);

  await BingoService.rehydrate(world.client);
  assertWinPaidOnce(payouts);
});

test('minuit avec une victoire en attente : les gains sont versés, la partie n’est pas effacée sans paiement', async () => {
  const payouts = memoryPayouts();
  const world = settlementWorld(payouts);
  bingo.activeGuessers = ['bob', 'alice'];
  bingo.activeGuesses = [12, TARGET];
  bingo.activeWinnerId = 'alice';

  await BingoService.expire(world.client, snapshot());
  assertWinPaidOnce(payouts);
  assert.equal(world.cleared.length, 1);
});

test('bail déjà pris par un versement en cours : la reprise n’y touche pas', async () => {
  const payouts = memoryPayouts();
  const world = settlementWorld(payouts);
  bingo.activeGuessers = ['alice'];
  bingo.activeWinnerId = 'alice';
  await BingoRepository.claimSettlement(bingo.activeStartedAt, new Date(), new Date(Date.now() + 60_000));

  await BingoService.rehydrate(world.client);
  assert.equal(payouts.wins.size, 0);
  assert.equal(world.cleared.length, 0);
  assert.equal(bingo.activeWinnerId, 'alice');
});

const settle = async () => {
  for (let i = 0; i < 50; i++) await new Promise(resolve => setImmediate(resolve));
};

test('échec du versement sans redémarrage : la reprise programmée une minute après paie le reste', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() });
  const payouts = memoryPayouts({ step: 'participation', times: 1 });
  const world = settlementWorld(payouts);
  await BingoService.play(world.client, 'bob', 12);
  await assert.rejects(BingoService.play(world.client, 'alice', TARGET), /participation/);
  assert.equal(payouts.games(), 0);

  mock.timers.tick(60_000);
  await settle();
  assertWinPaidOnce(payouts);
  assert.equal(world.cleared.length, 1);
});

test('redémarrage pendant le bail d’un processus arrêté : nouvel essai à l’échéance du bail, gains versés une fois', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() });
  const payouts = memoryPayouts();
  const world = settlementWorld(payouts);
  bingo.activeGuessers = ['bob', 'alice'];
  bingo.activeGuesses = [12, TARGET];
  bingo.activeWinnerId = 'alice';
  bingo.activeSettleUntil = new Date(Date.now() + 90_000);

  await BingoService.rehydrate(world.client);
  assert.equal(payouts.games(), 0, 'le bail court encore');
  mock.timers.tick(60_000);
  await settle();
  assert.equal(payouts.games(), 0);
  mock.timers.tick(31_000);
  await settle();
  assertWinPaidOnce(payouts);
  assert.equal(world.cleared.length, 1);
});

