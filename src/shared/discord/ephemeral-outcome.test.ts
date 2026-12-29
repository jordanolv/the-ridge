import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  DiscordAPIError,
  MessageFlags,
  MessageFlagsBitField,
  RESTJSONErrorCodes,
  type ButtonInteraction,
} from 'discord.js';
import {
  discordOutcomePort,
  GAME_OUTCOME_TTL_MS,
  InteractionOutcome,
  OutcomeRegistry,
  QUIZ_OUTCOME_TTL_MS,
  type OutcomeClock,
  type OutcomePayload,
  type OutcomePort,
} from './ephemeral-outcome';

function fakeClock(start = 1_700_000_000_000) {
  let now = start;
  let timers: { at: number; task: () => void; cancelled: boolean }[] = [];
  const clock: OutcomeClock = {
    now: () => now,
    schedule: (task, ms) => {
      const timer = { at: now + ms, task, cancelled: false };
      timers.push(timer);
      return () => {
        timer.cancelled = true;
      };
    },
  };
  return {
    clock,
    async advance(ms: number) {
      now += ms;
      const due = timers.filter((t) => !t.cancelled && t.at <= now);
      timers = timers.filter((t) => !due.includes(t));
      for (const timer of due) timer.task();
      await new Promise((resolve) => setImmediate(resolve));
    },
  };
}

type Call = { kind: 'deferUpdate' | 'deferReply' | 'update' | 'reply' | 'editReply' | 'deleteReply'; payload?: OutcomePayload };

function fakePort(ephemeralSourceId: string | null, deleteError?: unknown) {
  const calls: Call[] = [];
  let acknowledged = false;
  const ack = (kind: Call['kind']) => async (payload?: OutcomePayload) => {
    calls.push({ kind, payload });
    acknowledged = true;
  };
  const port: OutcomePort = {
    ephemeralSourceId,
    get acknowledged() {
      return acknowledged;
    },
    deferUpdate: ack('deferUpdate'),
    deferReply: ack('deferReply'),
    update: ack('update'),
    reply: ack('reply'),
    editReply: ack('editReply'),
    deleteReply: async () => {
      calls.push({ kind: 'deleteReply' });
      if (deleteError) throw deleteError;
    },
  };
  const kinds = () => calls.map((c) => c.kind);
  const text = () => {
    const rendered = calls.filter((c) => c.payload).at(-1)?.payload?.components[0];
    return rendered instanceof ContainerBuilder ? JSON.stringify(rendered.toJSON()) : '';
  };
  return { port, calls, kinds, text };
}

const apiError = (code: number) =>
  new DiscordAPIError({ code, message: 'refus' }, code, 404, 'DELETE', 'https://discord.com/api/v10/webhooks/app/token/messages/@original', { body: undefined });

const reportRow = () =>
  new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId('quiz:report:2026-12-29-abc:0').setLabel('Signaler').setStyle(ButtonStyle.Secondary),
  );

test('question éphémère : remplacée par la confirmation, effacée au bout de 10 s et pas avant', async () => {
  const { clock, advance } = fakeClock();
  const registry = new OutcomeRegistry(clock, () => assert.fail('aucune erreur attendue'));
  const { port, kinds, text } = fakePort('question');

  await new InteractionOutcome(port, GAME_OUTCOME_TTL_MS, registry).finish({ text: '✅ **Trouvé sans indice 🧠 !**' });

  assert.deepEqual(kinds(), ['update']);
  assert.match(text(), /Trouvé sans indice/);
  assert.match(text(), new RegExp(`<t:${Math.ceil((clock.now() + 10_000) / 1000)}:R>`));
  await advance(9_999);
  assert.deepEqual(kinds(), ['update']);
  await advance(1);
  assert.deepEqual(kinds(), ['update', 'deleteReply']);
});

test('quiz : la confirmation garde Signaler pendant 30 s, puis disparaît', async () => {
  const { clock, advance } = fakeClock();
  const registry = new OutcomeRegistry(clock);
  const { port, calls, kinds } = fakePort('question-quiz');
  const outcome = await new InteractionOutcome(port, QUIZ_OUTCOME_TTL_MS, registry).defer();

  await outcome.finish({ text: '✅ Bonne réponse !', rows: [reportRow()] });

  assert.deepEqual(kinds(), ['deferUpdate', 'editReply']);
  const row = calls[1]!.payload!.components[1] as ActionRowBuilder<ButtonBuilder>;
  assert.equal((row.components[0]!.toJSON() as { custom_id: string }).custom_id, 'quiz:report:2026-12-29-abc:0');
  await advance(GAME_OUTCOME_TTL_MS);
  await advance(QUIZ_OUTCOME_TTL_MS - GAME_OUTCOME_TTL_MS - 1);
  assert.equal(kinds().includes('deleteReply'), false);
  await advance(1);
  assert.equal(kinds().filter((k) => k === 'deleteReply').length, 1);
});

test('panneau public : jamais modifié, la confirmation part en éphémère et seule elle est effacée', async () => {
  const { clock, advance } = fakeClock();
  const registry = new OutcomeRegistry(clock);
  const direct = fakePort(null);
  await new InteractionOutcome(direct.port, GAME_OUTCOME_TTL_MS, registry).finish({ text: '🎲 Tu as joué le **42**' });
  assert.deepEqual(direct.kinds(), ['reply']);

  const deferred = fakePort(null);
  const outcome = await new InteractionOutcome(deferred.port, GAME_OUTCOME_TTL_MS, registry).defer();
  await outcome.finish({ text: 'Le bingo est terminé.' });
  assert.deepEqual(deferred.kinds(), ['deferReply', 'editReply']);

  await advance(GAME_OUTCOME_TTL_MS);
  assert.deepEqual(direct.kinds(), ['reply', 'deleteReply']);
  assert.deepEqual(deferred.kinds(), ['deferReply', 'editReply', 'deleteReply']);
});

test('tentative encore jouable : l’écran est mis à jour mais jamais effacé', async () => {
  const { clock, advance } = fakeClock();
  const registry = new OutcomeRegistry(clock);
  const { port, kinds } = fakePort('enigme');
  const outcome = await new InteractionOutcome(port, GAME_OUTCOME_TTL_MS, registry).defer();

  await outcome.keep([new ContainerBuilder()]);
  await advance(60 * 60_000);

  assert.deepEqual(kinds(), ['deferUpdate', 'editReply']);
});

test('double clic : le clic qui a gagné l’écriture garde l’écran, le perdant est acquitté sans rien changer', async () => {
  const { clock, advance } = fakeClock();
  const registry = new OutcomeRegistry(clock);
  const winner = fakePort('question');
  const loser = fakePort('question');
  const won = await new InteractionOutcome(winner.port, QUIZ_OUTCOME_TTL_MS, registry).defer();
  const lost = await new InteractionOutcome(loser.port, QUIZ_OUTCOME_TTL_MS, registry).defer();

  won.claim();
  await lost.finish({ text: 'Tu as déjà répondu à ta question du jour.' });
  await won.finish({ text: '✅ Bonne réponse !' });
  const late = fakePort('question');
  await new InteractionOutcome(late.port, QUIZ_OUTCOME_TTL_MS, registry).finish({ text: 'Tu as déjà répondu.' });

  assert.deepEqual(loser.kinds(), ['deferUpdate']);
  assert.deepEqual(late.kinds(), ['deferUpdate']);
  assert.deepEqual(winner.kinds(), ['deferUpdate', 'editReply']);
  await advance(QUIZ_OUTCOME_TTL_MS);
  assert.deepEqual(winner.kinds(), ['deferUpdate', 'editReply', 'deleteReply']);
  assert.deepEqual(loser.kinds(), ['deferUpdate']);
});

test('perdant arrivé avant le gagnant : la vraie confirmation l’écrase et un seul effacement part, à son heure', async () => {
  const { clock, advance } = fakeClock();
  const registry = new OutcomeRegistry(clock);
  const winner = fakePort('question');
  const loser = fakePort('question');
  const lost = await new InteractionOutcome(loser.port, QUIZ_OUTCOME_TTL_MS, registry).defer();
  const won = await new InteractionOutcome(winner.port, QUIZ_OUTCOME_TTL_MS, registry).defer();

  await lost.finish({ text: 'Tu as déjà répondu.' });
  await advance(5_000);
  won.claim();
  await won.finish({ text: '✅ Bonne réponse !' });

  await advance(QUIZ_OUTCOME_TTL_MS - 5_000);
  assert.equal(loser.kinds().includes('deleteReply'), false);
  assert.equal(winner.kinds().includes('deleteReply'), false);
  await advance(5_000);
  assert.deepEqual(winner.kinds(), ['deferUpdate', 'editReply', 'deleteReply']);
  assert.equal(loser.kinds().includes('deleteReply'), false);
});

test('message déjà fermé par le joueur ou jeton expiré : rien à signaler', async () => {
  for (const code of [RESTJSONErrorCodes.UnknownMessage, RESTJSONErrorCodes.UnknownWebhook, RESTJSONErrorCodes.InvalidWebhookToken]) {
    const { clock, advance } = fakeClock();
    const registry = new OutcomeRegistry(clock, () => assert.fail(`code ${code} ignoré`));
    const { port, kinds } = fakePort('question', apiError(code));
    await new InteractionOutcome(port, GAME_OUTCOME_TTL_MS, registry).finish({ text: 'ok' });
    await advance(GAME_OUTCOME_TTL_MS);
    assert.equal(kinds().at(-1), 'deleteReply');
  }
});

test('autre refus de Discord à l’effacement : journalisé, jamais levé, et le message est libéré', async () => {
  const { clock, advance } = fakeClock();
  const errors: unknown[] = [];
  const registry = new OutcomeRegistry(clock, (error) => errors.push(error));
  const { port } = fakePort('question', apiError(RESTJSONErrorCodes.MissingPermissions));
  const outcome = new InteractionOutcome(port, GAME_OUTCOME_TTL_MS, registry);
  await outcome.finish({ text: 'ok' });
  await advance(GAME_OUTCOME_TTL_MS);

  assert.equal(errors.length, 1);
  assert.equal(registry.ownerOf('question'), null);
});

function stubInteraction(kind: 'button' | 'modal', message: { id: string; ephemeral: boolean } | null) {
  const calls: string[] = [];
  const record = (name: string) => async () => {
    calls.push(name);
    interaction.replied = true;
  };
  const source = message && { id: message.id, flags: new MessageFlagsBitField(message.ephemeral ? MessageFlags.Ephemeral : 0) };
  const interaction = {
    deferred: false,
    replied: false,
    message: source,
    isButton: () => kind === 'button',
    isFromMessage: () => kind === 'modal' && source !== null,
    deferUpdate: record('deferUpdate'),
    deferReply: record('deferReply'),
    update: record('update'),
    reply: record('reply'),
    editReply: record('editReply'),
    deleteReply: record('deleteReply'),
  };
  return { interaction: interaction as unknown as ButtonInteraction, calls };
}

test('bouton d’un panneau public : jamais mis à jour ni supprimé, seule la réponse éphémère l’est', async () => {
  const { clock, advance } = fakeClock();
  const { interaction, calls } = stubInteraction('button', { id: 'panneau', ephemeral: false });
  const port = discordOutcomePort(interaction);
  assert.equal(port.ephemeralSourceId, null);

  await new InteractionOutcome(port, GAME_OUTCOME_TTL_MS, new OutcomeRegistry(clock)).finish({ text: 'Le bingo est terminé.' });
  await advance(GAME_OUTCOME_TTL_MS);
  assert.deepEqual(calls, ['reply', 'deleteReply']);
});

test('modale envoyée depuis la question éphémère : la question est remplacée ; sans message source, nouvelle réponse', () => {
  assert.equal(discordOutcomePort(stubInteraction('modal', { id: 'enigme', ephemeral: true }).interaction).ephemeralSourceId, 'enigme');
  assert.equal(discordOutcomePort(stubInteraction('button', { id: 'enigme', ephemeral: true }).interaction).ephemeralSourceId, 'enigme');
  assert.equal(discordOutcomePort(stubInteraction('modal', null).interaction).ephemeralSourceId, null);
});

test('rendu refusé par Discord : la réservation est rendue, le clic suivant sur la question s’affiche', async () => {
  const { clock } = fakeClock();
  const registry = new OutcomeRegistry(clock);
  const failing = fakePort('question');
  failing.port.editReply = async () => {
    throw apiError(RESTJSONErrorCodes.UnknownInteraction);
  };
  const outcome = await new InteractionOutcome(failing.port, QUIZ_OUTCOME_TTL_MS, registry).defer();
  outcome.claim();
  await assert.rejects(outcome.finish({ text: '✅ Bonne réponse !' }));
  assert.equal(registry.ownerOf('question'), null);

  const next = fakePort('question');
  await new InteractionOutcome(next.port, QUIZ_OUTCOME_TTL_MS, registry).finish({ text: 'Tu as déjà répondu.' });
  assert.deepEqual(next.kinds(), ['update']);
});

test('réservation jamais suivie d’une confirmation (handler en échec) : rendue au bout d’une minute', async () => {
  const { clock, advance } = fakeClock();
  const registry = new OutcomeRegistry(clock);
  const { port } = fakePort('question');
  new InteractionOutcome(port, QUIZ_OUTCOME_TTL_MS, registry).claim();

  await advance(59_999);
  assert.notEqual(registry.ownerOf('question'), null);
  await advance(1);
  assert.equal(registry.ownerOf('question'), null);
});

test('gagnant qui réserve pendant le rendu lent du perdant : sa confirmation s’affiche en dernier et lui seul efface', async () => {
  const { clock, advance } = fakeClock();
  const registry = new OutcomeRegistry(clock);
  const loser = fakePort('question');
  const winner = fakePort('question');
  const applied: string[] = [];
  let finishRender!: () => void;
  loser.port.update = async () => {
    await new Promise<void>((resolve) => (finishRender = resolve));
    applied.push('déjà trouvé');
  };
  winner.port.update = async () => {
    applied.push('✅ Trouvé');
  };

  const lost = new InteractionOutcome(loser.port, GAME_OUTCOME_TTL_MS, registry).finish({ text: 'déjà trouvé' });
  await new Promise((resolve) => setImmediate(resolve));
  const won = new InteractionOutcome(winner.port, GAME_OUTCOME_TTL_MS, registry);
  won.claim();
  const winning = won.finish({ text: '✅ Trouvé' });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(applied, [], 'la confirmation attend la requête déjà partie');
  finishRender();
  await Promise.all([lost, winning]);

  assert.deepEqual(applied, ['déjà trouvé', '✅ Trouvé']);
  await advance(GAME_OUTCOME_TTL_MS);
  assert.deepEqual(winner.kinds(), ['deleteReply']);
  assert.deepEqual(loser.kinds(), []);
});

test('perdant mis en file derrière la confirmation : il n’écrit rien', async () => {
  const { clock } = fakeClock();
  const registry = new OutcomeRegistry(clock);
  const winner = fakePort('question');
  const loser = fakePort('question');
  let finishRender!: () => void;
  const applied: string[] = [];
  winner.port.update = async () => {
    await new Promise<void>((resolve) => (finishRender = resolve));
    applied.push('✅ Trouvé');
  };
  loser.port.update = async () => {
    applied.push('déjà trouvé');
  };

  const won = new InteractionOutcome(winner.port, GAME_OUTCOME_TTL_MS, registry);
  won.claim();
  const winning = won.finish({ text: '✅ Trouvé' });
  await new Promise((resolve) => setImmediate(resolve));
  const lost = new InteractionOutcome(loser.port, GAME_OUTCOME_TTL_MS, registry).keep([new ContainerBuilder()]);
  finishRender();
  await Promise.all([winning, lost]);

  assert.deepEqual(applied, ['✅ Trouvé']);
  assert.deepEqual(loser.kinds(), ['deferUpdate']);
});
