import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import type { BotClient } from '../../bot/client';
import { buildMemberAccess, deriveEnigmeSignal, deriveQuizSignal } from './activity-signals.service';

const originalGuildId = process.env.GUILD_ID;

afterEach(() => {
  if (originalGuildId === undefined) delete process.env.GUILD_ID;
  else process.env.GUILD_ID = originalGuildId;
});

test('deriveEnigmeSignal ne divulgue jamais question, réponses, indice ni chronos secrets', () => {
  const now = Date.UTC(2026, 11, 18, 12, 0);
  const endsAt = new Date(Date.UTC(2026, 11, 18, 18, 0));
  const state = {
    activeThreadId: 'thread-1',
    riddle: {
      type: 'devinette',
      question: 'QUESTION_SECRETE_NE_PAS_FUITER',
      answers: ['REPONSE_SECRETE'],
      hint: 'INDICE_SECRET',
    },
    endsAt,
    solvers: [{ userId: 'bob', at: new Date(now - 60_000), durationMs: 12345, usedHint: false }],
    revealedAt: { bob: new Date(now - 72_345) },
    hintedAt: { charlie: new Date(now - 30_000) },
    attempts: { alice: 1, charlie: 3 },
  };

  const forAlice = deriveEnigmeSignal(state, 'alice', true, now);
  assert.deepEqual(forAlice, { active: true, actionable: true, endsAt: endsAt.getTime() });
  assert.doesNotMatch(JSON.stringify(forAlice), /QUESTION_SECRETE|REPONSE_SECRETE|INDICE_SECRET|12345|bob|charlie/);

  const forBob = deriveEnigmeSignal(state, 'bob', true, now);
  assert.equal(forBob.active, true);
  assert.equal(forBob.actionable, false);

  const forCharlie = deriveEnigmeSignal(state, 'charlie', true, now);
  assert.equal(forCharlie.active, true);
  assert.equal(forCharlie.actionable, false);

  const disabled = deriveEnigmeSignal(state, 'alice', false, now);
  assert.deepEqual(disabled, { active: false, actionable: false, endsAt: null });
});

test('deriveQuizSignal ne divulgue jamais questions, choix, réponses ni explications', () => {
  const now = Date.UTC(2026, 11, 18, 12, 0);
  const activeUntil = new Date(Date.UTC(2026, 11, 18, 21, 0));
  const config = {
    activeMessageId: 'msg-1',
    activeUntil,
    activeQuestions: [
      {
        id: 'q1',
        question: 'QUESTION_QUIZ_SECRETE',
        choices: ['A', 'BONNE_REPONSE_SECRETE', 'C', 'D'],
        answer: 1,
        explanation: 'EXPLICATION_SECRETE',
        theme: 'Histoire',
      },
      { id: 'q2', question: 'Q2', choices: ['A', 'B'], answer: 0, explanation: null, theme: 'Science' },
    ],
    activeAnswers: { bob: 1 },
  };

  const forAlice = deriveQuizSignal(config, 'alice', true, now);
  assert.deepEqual(forAlice, { active: true, actionable: true, endsAt: activeUntil.getTime(), themeCount: 2 });
  assert.doesNotMatch(JSON.stringify(forAlice), /QUESTION_QUIZ|BONNE_REPONSE|EXPLICATION|bob/);

  const forBob = deriveQuizSignal(config, 'bob', true, now);
  assert.equal(forBob.active, true);
  assert.equal(forBob.actionable, false);
});

test('buildMemberAccess applique les permissions ViewChannel sans jamais envoyer de message Discord', async () => {
  process.env.GUILD_ID = 'guild-1';
  let messagesSent = 0;

  const makeChannel = (allowedUsers: string[]) => ({
    permissionsFor: (member: { id: string }) => ({ has: () => allowedUsers.includes(member.id) }),
    send: async () => {
      messagesSent += 1;
    },
  });

  const client = {
    guilds: {
      cache: new Map([
        [
          'guild-1',
          {
            members: {
              fetch: async (id: string) => (id === 'outsider' ? null : { id }),
            },
            channels: {
              cache: new Map([
                ['public', makeChannel(['alice', 'bob'])],
                ['staff-only', makeChannel(['alice'])],
              ]),
              fetch: async () => null,
            },
          },
        ],
      ]),
    },
  } as unknown as BotClient;

  const alice = await buildMemberAccess(client, 'alice', ['public', 'staff-only']);
  assert.equal(alice.inGuild, true);
  assert.equal(alice.canViewChannel('public'), true);
  assert.equal(alice.canViewChannel('staff-only'), true);

  const bob = await buildMemberAccess(client, 'bob', ['public', 'staff-only']);
  assert.equal(bob.inGuild, true);
  assert.equal(bob.canViewChannel('public'), true);
  assert.equal(bob.canViewChannel('staff-only'), false);

  const outsider = await buildMemberAccess(client, 'outsider', ['public', 'staff-only']);
  assert.equal(outsider.inGuild, false);
  assert.equal(outsider.canViewChannel('public'), false);

  assert.equal(messagesSent, 0);
});
