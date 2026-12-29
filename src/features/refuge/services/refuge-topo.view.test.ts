import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { RefugeProgramItem } from '../refuge-scene.types';
import { MAX_TOPO_ITEMS, parisHour, TOPO_HEADING, topoText } from './refuge-topo.view';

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

const line = (text: string) => text.split('\n')[1];

test('une ligne sous le titre : heures de Paris dans l’ordre, comme la maquette', () => {
  const text = topoText([PARTY, QUIZ, BINGO], at('2026-12-28T09:15:00Z'));
  assert.equal(text.split('\n').length, 2);
  assert.equal(text.split('\n')[0], TOPO_HEADING);
  assert.equal(line(text), '**12 h**　Bingo　·　**13 h**　Quiz du jour　·　**21 h 30**　Soirée \\*Among Us\\*');
});

test('heure de Paris en toutes lettres, minutes seulement si elles comptent', () => {
  assert.equal(parisHour(at('2026-12-28T12:00:00Z')), '13 h');
  assert.equal(parisHour(at('2026-12-28T08:05:00Z')), '9 h 05');
  assert.equal(parisHour(at('2026-07-01T19:00:00Z')), '21 h');
});

test('ce qui est passé disparaît, ce qui est en cours passe devant', () => {
  const text = topoText([BINGO, { ...QUIZ, live: true }, PARTY], at('2026-12-28T15:00:00Z'));
  assert.equal(line(text), '🟢 **Quiz du jour** en cours　·　**21 h 30**　Soirée \\*Among Us\\*');
});

test('rien ne reste à venir : message du soir ; journée vide : état explicite', () => {
  assert.match(line(topoText([BINGO], at('2026-12-28T22:00:00Z'))), /Plus rien au programme aujourd’hui/);
  assert.match(line(topoText([{ ...PARTY, live: true }], at('2026-12-28T22:00:00Z'))), /Soirée .* en cours/);
  assert.equal(line(topoText([], at('2026-12-28T09:00:00Z'))), 'Journée calme : rien au programme aujourd’hui.');
});

test('trop de rendez-vous : les premiers à venir, le reste compté', () => {
  const parties = Array.from({ length: 9 }, (_, index) => item(`Soirée ${index}`, `2026-12-28T${String(10 + index).padStart(2, '0')}:00:00Z`));
  const text = line(topoText(parties, at('2026-12-28T12:30:00Z')));
  assert.equal(text.match(/Soirée/g)?.length, MAX_TOPO_ITEMS);
  assert.match(text, /Soirée 3/);
  assert.doesNotMatch(text, /Soirée 2\b/);
  assert.ok(text.endsWith('+ 2'));
});

test('un titre ne peut ni mentionner ni casser la mise en forme', () => {
  assert.equal(line(topoText([item('@everyone **gras**', '2026-12-28T20:00:00Z')], at('2026-12-28T09:00:00Z'))), '**21 h**　@\u200beveryone \\*\\*gras\\*\\*');
});
