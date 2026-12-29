import { afterEach, beforeEach, mock, test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { MessageFlags, MessageFlagsBitField, type ButtonInteraction, type ModalSubmitInteraction } from 'discord.js';
import { LivePanel } from '../../../../shared/discord/live-panel';
import { UserService } from '../../../user/services/user.service';
import type { IEnigmeStateDoc, Solver } from '../models/enigme-state.model';
import { EnigmeRepository } from '../repositories/enigme.repository';
import { ENIGME_MAX_ATTEMPTS } from '../constants/enigme.constants';
import { EnigmeService } from './enigme.service';

const SALON = 'salon-jeux';

interface FakeState {
  activeThreadId?: string;
  riddle?: { type: 'devinette'; question: string; answers: string[]; hint: string };
  startedAt: Date;
  endsAt: Date;
  attempts: Record<string, number>;
  solvers: Solver[];
  hintedAt: Record<string, Date>;
  revealedAt: Record<string, Date>;
}

let state: FakeState;

beforeEach(() => {
  state = {
    activeThreadId: SALON,
    riddle: { type: 'devinette', question: 'Qui monte sans jamais descendre ?', answers: ['âge'], hint: 'Il compte les années.' },
    startedAt: new Date(Date.now() - 60_000),
    endsAt: new Date(Date.now() + 3600_000),
    attempts: {},
    solvers: [],
    hintedAt: {},
    revealedAt: {},
  };
  mock.method(EnigmeRepository, 'get', async () => structuredClone(state) as unknown as IEnigmeStateDoc);
  mock.method(EnigmeRepository, 'claimAttempt', async (userId: string, threadId: string, max: number) => {
    if (threadId !== state.activeThreadId || state.solvers.some((s) => s.userId === userId)) return null;
    if ((state.attempts[userId] ?? 0) >= max) return null;
    state.attempts[userId] = (state.attempts[userId] ?? 0) + 1;
    return state.attempts[userId];
  });
  mock.method(EnigmeRepository, 'addSolver', async (userId: string, at: Date, durationMs: number, usedHint: boolean) => {
    if (state.solvers.some((s) => s.userId === userId)) return false;
    state.solvers.push({ userId, at, durationMs, usedHint });
    return true;
  });
  mock.method(EnigmeRepository, 'takeHint', async (userId: string) => {
    state.hintedAt[userId] ??= new Date();
  });
  mock.method(UserService, 'recordArcadeAttempt', async () => {});
  mock.method(LivePanel.prototype, 'refresh', async () => {});
});

afterEach(() => mock.restoreAll());

interface Screen {
  messageId: string;
  calls: string[];
  texts: string[];
  buttons: string[][];
}

let screens = 0;

function screenOf(): Screen {
  return { messageId: `enigme-ephemere-${++screens}`, calls: [], texts: [], buttons: [] };
}

function render(screen: Screen, components: { toJSON(): unknown }[]) {
  const json = JSON.stringify(components.map((c) => c.toJSON()));
  screen.texts.push(json);
  screen.buttons.push([...json.matchAll(/"custom_id":"([^"]+)"/g)].map((m) => m[1]!));
}

function interactionOn(screen: Screen, kind: 'button' | 'modal', userId: string, answer = '', ephemeralSource = true) {
  const interaction = {
    user: { id: userId },
    client: {},
    deferred: false,
    replied: false,
    message: { id: screen.messageId, flags: new MessageFlagsBitField(ephemeralSource ? MessageFlags.Ephemeral : 0) },
    isButton: () => kind === 'button',
    isFromMessage: () => kind === 'modal',
    fields: { getTextInputValue: () => answer },
    deferUpdate: async () => {
      screen.calls.push('deferUpdate');
      interaction.deferred = true;
    },
    deferReply: async () => {
      screen.calls.push('deferReply');
      interaction.deferred = true;
    },
    update: async ({ components }: { components: { toJSON(): unknown }[] }) => {
      screen.calls.push('update');
      interaction.replied = true;
      render(screen, components);
    },
    reply: async ({ components }: { components: { toJSON(): unknown }[] }) => {
      screen.calls.push('reply');
      interaction.replied = true;
      render(screen, components);
    },
    editReply: async ({ components }: { components: { toJSON(): unknown }[] }) => {
      screen.calls.push('editReply');
      render(screen, components);
    },
    deleteReply: async () => {
      screen.calls.push('deleteReply');
    },
    showModal: async () => {
      screen.calls.push('showModal');
    },
  };
  return interaction;
}

const submit = (screen: Screen, userId: string, answer: string) =>
  EnigmeService.handleModal(interactionOn(screen, 'modal', userId, answer) as unknown as ModalSubmitInteraction);

async function elapse(t: TestContext, ms: number) {
  t.mock.timers.tick(ms);
  await new Promise((resolve) => setImmediate(resolve));
}

test('mauvaise réponse avec des essais restants : l’énigme reste à l’écran, jamais effacée', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const screen = screenOf();

  await submit(screen, 'alice', 'temps');
  await elapse(t, 60 * 60_000);

  assert.deepEqual(screen.calls, ['deferUpdate', 'editReply']);
  assert.match(screen.texts[0]!, /Qui monte sans jamais descendre/);
  assert.match(screen.texts[0]!, /Il te reste \*\*2\*\* essais/);
  assert.deepEqual(screen.buttons[0], ['enigme:answer', 'enigme:hint']);
});

test('bonne réponse : la question éphémère devient la confirmation, effacée au bout de 10 s', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const screen = screenOf();

  await submit(screen, 'alice', 'Âge');

  assert.deepEqual(screen.calls, ['deferUpdate', 'editReply']);
  assert.match(screen.texts[0]!, /Trouvé sans indice/);
  assert.doesNotMatch(screen.texts[0]!, /Qui monte sans jamais descendre/);
  assert.deepEqual(screen.buttons[0], []);
  assert.equal(state.solvers.length, 1);
  await elapse(t, 9_999);
  assert.equal(screen.calls.includes('deleteReply'), false);
  await elapse(t, 1);
  assert.deepEqual(screen.calls, ['deferUpdate', 'editReply', 'deleteReply']);
});

test('dernier essai raté : confirmation finale, effacée après 10 s', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  state.attempts.alice = ENIGME_MAX_ATTEMPTS - 1;
  const screen = screenOf();

  await submit(screen, 'alice', 'temps');
  await elapse(t, 10_000);

  assert.match(screen.texts[0]!, /dernier essai/);
  assert.deepEqual(screen.calls, ['deferUpdate', 'editReply', 'deleteReply']);
});

test('deux réponses justes envoyées ensemble depuis deux énigmes ouvertes : un seul chrono, deux écrans fermés', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const first = screenOf();
  const second = screenOf();

  await Promise.all([submit(first, 'alice', 'âge'), submit(second, 'alice', 'âge')]);

  assert.equal(state.solvers.length, 1);
  const shown = [first.texts[0]!, second.texts[0]!];
  assert.equal(shown.filter((text) => /Trouvé sans indice/.test(text)).length, 1);
  assert.equal(shown.filter((text) => /déjà trouvé/.test(text)).length, 1);
  await elapse(t, 10_000);
  assert.equal(first.calls.at(-1), 'deleteReply');
  assert.equal(second.calls.at(-1), 'deleteReply');
});

test('deux réponses justes depuis la même fenêtre, le perdant répondu en premier : le chrono enregistré reste affiché', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const winner = screenOf();
  const loser = { ...screenOf(), messageId: winner.messageId };
  let releaseWinner!: () => void;
  const winnerWritten = new Promise<void>((resolve) => (releaseWinner = resolve));
  let calls = 0;
  mock.method(EnigmeRepository, 'addSolver', async (userId: string, at: Date, durationMs: number, usedHint: boolean) => {
    if (++calls === 1) {
      await winnerWritten;
      state.solvers.push({ userId, at, durationMs, usedHint });
      return true;
    }
    return false;
  });

  const won = submit(winner, 'alice', 'âge');
  await new Promise((resolve) => setImmediate(resolve));
  await submit(loser, 'alice', 'âge');
  releaseWinner();
  await won;
  await elapse(t, 10_000);

  assert.match(loser.texts[0]!, /déjà trouvé/);
  assert.match(winner.texts.at(-1)!, /Trouvé sans indice/);
  assert.deepEqual(winner.calls, ['deferUpdate', 'editReply', 'deleteReply']);
  assert.deepEqual(loser.calls, ['deferUpdate', 'editReply']);
});

test('dernier essai raté revenu après la bonne réponse depuis la même fenêtre : le succès reste affiché', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  state.attempts.alice = ENIGME_MAX_ATTEMPTS - 2;
  const right = screenOf();
  const wrong = { ...screenOf(), messageId: right.messageId };
  let releaseWrong!: () => void;
  const wrongReturns = new Promise<void>((resolve) => (releaseWrong = resolve));
  let claims = 0;
  mock.method(EnigmeRepository, 'claimAttempt', async (userId: string) => {
    state.attempts[userId] = (state.attempts[userId] ?? 0) + 1;
    const taken = state.attempts[userId];
    if (++claims === 2) await wrongReturns;
    return taken;
  });

  const succeeded = submit(right, 'alice', 'âge');
  const failed = submit(wrong, 'alice', 'temps');
  await succeeded;
  releaseWrong();
  await failed;
  await elapse(t, 10_000);

  assert.equal(state.solvers.length, 1);
  assert.match(right.texts.at(-1)!, /Trouvé sans indice/);
  assert.deepEqual(right.calls, ['deferUpdate', 'editReply', 'deleteReply']);
  assert.deepEqual(wrong.calls, ['deferUpdate']);
});

test('indice ou « Répondre » sur une énigme déjà trouvée : l’ancienne fenêtre se ferme, sans indice pris', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  state.solvers.push({ userId: 'alice', at: new Date(), durationMs: 1_000, usedHint: false });
  const hint = screenOf();
  const answer = screenOf();

  await EnigmeService.handleHint(interactionOn(hint, 'button', 'alice') as unknown as ButtonInteraction);
  await EnigmeService.handleButton(interactionOn(answer, 'button', 'alice') as unknown as ButtonInteraction);
  await elapse(t, 10_000);

  assert.equal(state.hintedAt.alice, undefined);
  assert.deepEqual(hint.calls, ['update', 'deleteReply']);
  assert.deepEqual(answer.calls, ['update', 'deleteReply']);
  assert.match(hint.texts[0]!, /déjà trouvé/);
});

test('indice pendant la partie : l’énigme reste jouable, rien n’est effacé', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const screen = screenOf();

  await EnigmeService.handleHint(interactionOn(screen, 'button', 'alice') as unknown as ButtonInteraction);
  await elapse(t, 60 * 60_000);

  assert.deepEqual(screen.calls, ['update']);
  assert.match(screen.texts[0]!, /Il compte les années/);
  assert.ok(state.hintedAt.alice);
});

test('« Répondre » pendant la partie : la modale s’ouvre, la question reste', async () => {
  const screen = screenOf();
  await EnigmeService.handleButton(interactionOn(screen, 'button', 'alice') as unknown as ButtonInteraction);
  assert.deepEqual(screen.calls, ['showModal']);
});

test('énigme terminée, clic sur le panneau public : réponse éphémère neuve, effacée seule, le panneau n’est pas touché', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  state.endsAt = new Date(Date.now() - 1_000);
  const screen = screenOf();

  await EnigmeService.handleReveal(interactionOn(screen, 'button', 'alice', '', false) as unknown as ButtonInteraction);
  await elapse(t, 10_000);

  assert.deepEqual(screen.calls, ['reply', 'deleteReply']);
  assert.match(screen.texts[0]!, /terminée/);
});
