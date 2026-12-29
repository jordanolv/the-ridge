import { afterEach, beforeEach, mock, test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { MessageFlags, MessageFlagsBitField, type ButtonInteraction } from 'discord.js';
import type { BotClient } from '../../../bot/client';
import UserModel from '../../user/models/user.model';
import type { IQuizConfigDoc } from '../models/quiz-config.model';
import { QuizConfigRepository } from '../repositories/quiz-config.repository';
import { quizOverrideStore, quizParticipationStore } from '../repositories/quiz-reports.repository';
import { QuizService, type QuizQuestion } from './quiz.service';

const SESSION = '2026-12-29-quiz';
const QUESTION: QuizQuestion = {
  id: 'q-everest',
  question: 'Quel est le plus haut sommet du monde ?',
  choices: ['K2', 'Everest', 'Mont Blanc', 'Aconcagua'],
  answer: 1,
  explanation: null,
  theme: 'Montagne',
};

let choices: Record<string, string>;
let answers: Record<string, number>;

beforeEach(() => {
  choices = {};
  answers = {};
  mock.method(QuizConfigRepository, 'getOrCreate', async () =>
    ({
      activeSessionId: SESSION,
      activeQuestions: [QUESTION],
      activeThemeChoices: { ...choices },
      activeAnswers: { ...answers },
      firstCorrectByQuestion: {},
    }) as unknown as IQuizConfigDoc,
  );
  mock.method(QuizConfigRepository, 'saveThemeChoice', async (userId: string, questionId: string) => {
    choices[userId] = questionId;
  });
  mock.method(QuizConfigRepository, 'claimAnswer', async (userId: string, choiceIndex: number, questionId: string) => {
    if (answers[userId] !== undefined || choices[userId] !== questionId) return { claimed: false, isFirst: false };
    answers[userId] = choiceIndex;
    return { claimed: true, isFirst: false };
  });
  mock.method(quizOverrideStore, 'find', async () => null);
  mock.method(quizParticipationStore, 'record', async () => {});
  mock.method(UserModel, 'findOne', () => ({ select: () => ({ lean: async () => null }) }));
});

afterEach(() => mock.restoreAll());

interface Screen {
  messageId: string;
  calls: string[];
  texts: string[];
}

let screens = 0;
const screenOf = (): Screen => ({ messageId: `quiz-${++screens}`, calls: [], texts: [] });

function click(screen: Screen, customId: string, userId: string, ephemeralSource: boolean) {
  const interaction = {
    customId,
    user: { id: userId },
    deferred: false,
    replied: false,
    message: { id: screen.messageId, flags: new MessageFlagsBitField(ephemeralSource ? MessageFlags.Ephemeral : 0) },
    isButton: () => true,
    deferUpdate: async () => {
      screen.calls.push('deferUpdate');
      interaction.deferred = true;
    },
    deferReply: async () => {
      screen.calls.push('deferReply');
      interaction.deferred = true;
    },
    editReply: async ({ components }: { components: { toJSON(): unknown }[] }) => {
      screen.calls.push('editReply');
      screen.texts.push(JSON.stringify(components.map((c) => c.toJSON())));
    },
    update: async () => assert.fail('réponse différée : jamais d’update direct'),
    reply: async () => assert.fail('réponse différée : jamais de reply direct'),
    deleteReply: async () => {
      screen.calls.push('deleteReply');
    },
  };
  return interaction as unknown as ButtonInteraction;
}

const client = {} as BotClient;
const answer = (screen: Screen, userId: string, choice: number) =>
  QuizService.handleAnswer(client, click(screen, `quiz:answer:${QUESTION.id}:${choice}`, userId, true));
const pickTheme = (screen: Screen, userId: string) =>
  QuizService.handleThemePick(client, click(screen, `quiz:theme:${QUESTION.id}`, userId, false));

async function elapse(t: TestContext, ms: number) {
  t.mock.timers.tick(ms);
  await new Promise((resolve) => setImmediate(resolve));
}

test('choix du thème : la question s’ouvre en éphémère et reste tant qu’elle n’a pas de réponse', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const chooser = screenOf();

  await pickTheme(chooser, 'alice');
  await elapse(t, 60 * 60_000);

  assert.deepEqual(chooser.calls, ['deferReply', 'editReply']);
  assert.match(chooser.texts[0]!, /plus haut sommet/);
  assert.match(chooser.texts[0]!, /quiz:answer:q-everest:1/);
});

test('réponse : la question devient la confirmation avec Signaler, effacée au bout de 30 s', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  choices.alice = QUESTION.id;
  const question = screenOf();

  await answer(question, 'alice', 0);

  assert.deepEqual(question.calls, ['deferUpdate', 'editReply']);
  assert.match(question.texts[0]!, /Mauvaise réponse/);
  assert.match(question.texts[0]!, /ta réponse : \*\*K2\*\*/);
  assert.match(question.texts[0]!, new RegExp(`quiz:report:${SESSION}:0`));
  assert.doesNotMatch(question.texts[0]!, /quiz:answer/);
  await elapse(t, 29_999);
  assert.equal(question.calls.includes('deleteReply'), false);
  await elapse(t, 1);
  assert.deepEqual(question.calls, ['deferUpdate', 'editReply', 'deleteReply']);
});

test('double clic sur deux choix : une seule réponse, le second clic ne remplace pas la confirmation', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  choices.alice = QUESTION.id;
  const question = screenOf();
  const sameMessage = { ...screenOf(), messageId: question.messageId };

  await Promise.all([answer(question, 'alice', 0), answer(sameMessage, 'alice', 2)]);
  await elapse(t, 30_000);

  assert.equal(answers.alice, 0);
  assert.deepEqual(question.calls, ['deferUpdate', 'editReply', 'deleteReply']);
  assert.deepEqual(sameMessage.calls, ['deferUpdate']);
});

test('autre question ouverte avant de répondre : elle se ferme sur « déjà répondu », effacée après 30 s', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  choices.alice = QUESTION.id;
  answers.alice = 1;
  const older = screenOf();
  const chooser = screenOf();

  await answer(older, 'alice', 3);
  await pickTheme(chooser, 'alice');
  await elapse(t, 30_000);

  assert.match(older.texts[0]!, /déjà répondu/);
  assert.deepEqual(older.calls, ['deferUpdate', 'editReply', 'deleteReply']);
  assert.deepEqual(chooser.calls, ['deferReply', 'editReply', 'deleteReply']);
  assert.equal(answers.alice, 1);
});
