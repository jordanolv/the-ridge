import { test } from 'node:test';
import assert from 'node:assert/strict';
import bank from '../data/enigmes.json';
import type { Riddle } from '../models/enigme-state.model';
import { ENIGME_TYPE_LABELS, EnigmeBankService, normalizeAnswer, sourceCredit } from './enigme-bank.service';

const BANK = bank as Riddle[];
const SOURCED = BANK.filter((r) => r.source);

test('chaque énigme de la banque a un type connu, une question, des réponses et un indice', () => {
  for (const r of BANK) {
    assert.ok(r.type in ENIGME_TYPE_LABELS, r.question);
    assert.ok(r.question.trim().length > 0);
    assert.ok(r.hint.trim().length > 0, r.question);
    assert.ok(r.answers.length > 0 && r.answers.every((a) => normalizeAnswer(a).length > 0), r.question);
  }
});

test('aucune question n est posée deux fois', () => {
  const questions = BANK.map((r) => r.question);
  assert.equal(new Set(questions).size, questions.length);
});

test('les énigmes des recueils citent leur source Wikisource', () => {
  assert.ok(SOURCED.length >= 60);
  for (const r of SOURCED) {
    const s = r.source!;
    assert.ok(['devinette', 'charade'].includes(r.type), s.item);
    assert.ok(s.book && s.author && s.item, s.item);
    assert.ok([1852, 1858].includes(s.year), s.item);
    assert.match(s.url, /^https:\/\/fr\.wikisource\.org\/wiki\//);
  }
  const items = SOURCED.map((r) => `${r.source!.book}#${r.source!.item}`);
  assert.equal(new Set(items).size, items.length, 'une même pièce reprise deux fois');
});

test('une réponse d une énigme des recueils n appartient à aucune autre énigme', () => {
  const owner = new Map<string, Riddle>();
  for (const r of BANK) {
    for (const a of r.answers) {
      const key = normalizeAnswer(a);
      const other = owner.get(key);
      if (other && other !== r && (r.source || other.source)) {
        assert.fail(`« ${a} » répond à « ${r.answers[0]} » et à « ${other.answers[0]} »`);
      }
      owner.set(key, r);
    }
  }
});

test('l indice d une énigme des recueils ne donne pas la réponse', () => {
  for (const r of SOURCED) {
    const hint = normalizeAnswer(r.hint);
    const giveaway = r.answers.filter((a) => normalizeAnswer(a).length >= 4 && hint.includes(normalizeAnswer(a)));
    assert.deepEqual(giveaway, [], r.answers[0]);
  }
});

test('la réponse principale est acceptée sans accents ni majuscules', () => {
  for (const r of SOURCED) {
    const typed = r.answers[0].normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
    assert.ok(EnigmeBankService.isCorrect(r, typed), r.answers[0]);
  }
});

test('la charade du démon garde son piège : « mon » y figure trois fois', () => {
  const demon = SOURCED.find((r) => r.answers[0] === 'démon')!;
  assert.equal(demon.question.match(/\bmon\b/gi)?.length, 3);
});

test('le crédit affiché à la révélation nomme l auteur, le recueil et le lien', () => {
  const voltaire = SOURCED.find((r) => r.source!.attributedTo === 'Voltaire')!;
  const credit = sourceCredit(voltaire.source!);
  assert.match(credit, /^-# 📜 Voltaire · \*Le livre des jeux d'esprit/);
  assert.match(credit, /Félix Mouttet, 1852/);
  assert.ok(credit.includes(`[Wikisource](${voltaire.source!.url})`));
});
