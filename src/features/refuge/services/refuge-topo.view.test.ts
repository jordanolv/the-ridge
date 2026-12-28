import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { RefugeProgramItem } from '../refuge-scene.types';
import { MAX_PROGRAM_LINES, topoText } from './refuge-topo.view';

const at = (iso: string) => new Date(iso);
const item = (title: string, startsAt: string, extra: Partial<RefugeProgramItem> = {}): RefugeProgramItem => ({
  emoji: '🎯',
  title,
  detail: null,
  startsAt: at(startsAt),
  live: false,
  ...extra,
});

const BINGO = item('Bingo', '2026-12-28T11:00:00Z');
const QUIZ = item('Quiz du jour', '2026-12-28T12:00:00Z', { emoji: '❓', detail: 'réponses à 22h' });
const PARTY = item('Soirée *Among Us*', '2026-12-28T20:30:00Z', { emoji: '🎉', detail: 'Among Us' });

test('heures de Paris, date du jour en français et prochain rendez-vous en temps relatif Discord', () => {
  const text = topoText([PARTY, QUIZ, BINGO], at('2026-12-28T09:15:00Z'));
  const lines = text.split('\n');
  assert.equal(lines[0], '### 🗺️ Topo du jour · lundi 28 décembre');
  assert.equal(lines[1], '`12:00` 🎯 **Bingo**');
  assert.equal(lines[2], '`13:00` ❓ **Quiz du jour** · réponses à 22h');
  assert.match(lines[3], /^`21:30` 🎉 \*\*Soirée \\\*Among Us\\\*\*\* · Among Us$/);
  assert.equal(lines[4], `> ⏭️ Prochain rendez-vous : **Bingo** à 12:00, <t:${Date.parse('2026-12-28T11:00:00Z') / 1000}:R>`);
});

test('en cours et terminé : le passé se fait discret, le prochain saute ce qui a commencé', () => {
  const text = topoText([BINGO, { ...QUIZ, live: true }, PARTY], at('2026-12-28T15:00:00Z'));
  assert.match(text, /-# ✓ 12:00 · 🎯 Bingo · terminé/);
  assert.match(text, /`13:00` ❓ \*\*Quiz du jour\*\* · réponses à 22h · 🟢 \*\*en cours\*\*/);
  assert.match(text, /Prochain rendez-vous : \*\*Soirée/);
});

test('rien ne reste à venir : message du soir, ou en cours si un rendez-vous dure encore', () => {
  assert.match(topoText([BINGO], at('2026-12-28T22:00:00Z')), /Plus rien au programme aujourd’hui/);
  assert.match(topoText([{ ...PARTY, live: true }], at('2026-12-28T22:00:00Z')), /Ça se passe maintenant/);
});

test('journée sans rendez-vous : état vide explicite', () => {
  const text = topoText([], at('2026-12-28T09:00:00Z'));
  assert.match(text, /Journée calme : rien au programme aujourd’hui\./);
  assert.doesNotMatch(text, /Prochain/);
});

test('trop de rendez-vous : ce qui vient d’abord, le reste résumé', () => {
  const parties = Array.from({ length: 9 }, (_, index) => item(`Soirée ${index}`, `2026-12-28T${String(10 + index).padStart(2, '0')}:00:00Z`));
  const text = topoText(parties, at('2026-12-28T12:30:00Z'));
  const shown = text.split('\n').filter(line => line.includes('Soirée'));
  assert.equal(shown.filter(line => !line.startsWith('>')).length, MAX_PROGRAM_LINES);
  assert.match(text, /\+ 3 autres rendez-vous aujourd’hui/);
  assert.match(text, /Soirée 8/);
  assert.doesNotMatch(text, /Soirée 0 /);
});
