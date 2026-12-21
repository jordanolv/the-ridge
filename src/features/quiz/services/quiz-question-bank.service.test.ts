import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { QuizQuestionBankService } from './quiz-question-bank.service';
import type { QuizQuestionOverrideRecord } from '../quiz-reports.types';
import { drawableQuestion } from './quiz-question-overrides';

const bank: { id: string; category: string; choices: string[] }[] = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../data/questions.json'), 'utf-8'),
);

const disabled = (questionId: string): QuizQuestionOverrideRecord => ({ questionId, correctChoiceText: null, disabled: true });

test('une question désactivée n’est plus jamais tirée', () => {
  const kept = new Map<string, string>();
  for (const q of bank) if (!kept.has(q.category)) kept.set(q.category, `bank:${q.id}`);
  const allowed = new Set(kept.values());
  const overrides = new Map(bank.filter(q => !allowed.has(`bank:${q.id}`)).map(q => [`bank:${q.id}`, disabled(`bank:${q.id}`)]));

  for (let draw = 0; draw < 60; draw++) {
    for (const question of QuizQuestionBankService.generateSet([], 4, overrides)) {
      if (question.id.startsWith('bank:')) assert.ok(allowed.has(question.id), `${question.id} est désactivée`);
    }
  }
});

test('une bonne réponse corrigée suit les choix mélangés, et une correction absente des choix écarte la question', () => {
  const question = { id: 'bank:q', question: '?', choices: ['Perth', 'Sydney', 'Canberra'], answer: 1 };
  const corrected = new Map([['bank:q', { questionId: 'bank:q', correctChoiceText: 'Canberra', disabled: false }]]);
  assert.equal(drawableQuestion(question, corrected)?.answer, 2);
  const elsewhere = new Map([['bank:q', { questionId: 'bank:q', correctChoiceText: 'Darwin', disabled: false }]]);
  assert.equal(drawableQuestion(question, elsewhere), null);
  assert.equal(drawableQuestion(question, new Map([['bank:q', disabled('bank:q')]])), null);
});
