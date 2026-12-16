import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PrimeScheduledTournament, PrimeTournament } from '../rocket-league.types';
import {
  announcementDue,
  estimateFromPreviousWeek,
  matchesFilters,
  modeOf,
  registrationOpen,
  reminderDue,
  slotKey,
  slotsFromSchedule,
} from './schedule.rules';

const T0 = 1_797_436_800;
const WEEK = 7 * 24 * 3600;

let nextId = 1;
function tournament(title: string, startTime: number, teamSize: number, gameMode = 0): PrimeTournament {
  return { ID: nextId++, Title: title, StartTime: startTime, GameMode: gameMode, TeamSize: teamSize, ScheduleID: startTime };
}

function schedule(time: number, ...tournaments: PrimeTournament[]): PrimeScheduledTournament {
  return { Time: time, ScheduleID: time, Tournaments: tournaments };
}

test('un créneau Prime donne un seul tournoi, avec l heure de son 2nd Chance', () => {
  const slots = slotsFromSchedule([
    schedule(T0, tournament('2v2 Pentathlon', T0, 2, 27), tournament('2v2 Pentathlon (2nd Chance)', T0 + 900, 2, 27)),
  ]);
  assert.deepEqual(slots, [{
    key: slotKey(T0, 'Pentathlon', 2),
    startTime: T0,
    title: '2v2 Pentathlon',
    mode: 'Pentathlon',
    teamSize: 2,
    secondChanceTime: T0 + 900,
  }]);
});

test('les tranches de rang et les créneaux répétés d une réponse à l autre ne font qu un tournoi', () => {
  const response = [
    schedule(T0, tournament('3v3 Soccar', T0, 3), tournament('3v3 Soccar', T0, 3), tournament('3v3 Soccar (2nd Chance)', T0 + 900, 3)),
    schedule(T0, tournament('3v3 Soccar', T0, 3)),
  ];
  assert.equal(slotsFromSchedule(response).length, 1);
  assert.deepEqual(slotsFromSchedule(response).map((slot) => slot.key), slotsFromSchedule([response[1]]).map((slot) => slot.key));
});

test('deux modes à la même heure restent deux tournois, triés par heure', () => {
  const slots = slotsFromSchedule([
    schedule(T0 + 3600, tournament('2v2 Heatseeker', T0 + 3600, 2, 6)),
    schedule(T0, tournament('2v2 Soccar', T0, 2), tournament('3v3 Soccar', T0, 3)),
  ]);
  assert.deepEqual(slots.map((slot) => slot.title), ['2v2 Soccar', '3v3 Soccar', '2v2 Heatseeker']);
});

test('le mode se lit dans le titre, à défaut dans le GameMode', () => {
  assert.equal(modeOf({ Title: '3v3 Snow Day (2nd Chance)', GameMode: 2 }), 'Snow Day');
  assert.equal(modeOf({ Title: null, GameMode: 6 }), 'Heatseeker');
  assert.equal(modeOf({ Title: '', GameMode: 99 }), 'Mode 99');
});

test('les filtres vides laissent tout passer, sinon mode et taille doivent correspondre', () => {
  const slot = { mode: 'Snow Day', teamSize: 3 };
  assert.equal(matchesFilters(slot, { modes: [], teamSizes: [] }), true);
  assert.equal(matchesFilters(slot, { modes: ['snow day'], teamSizes: [] }), true);
  assert.equal(matchesFilters(slot, { modes: ['Soccar'], teamSizes: [] }), false);
  assert.equal(matchesFilters(slot, { modes: [], teamSizes: [2] }), false);
  assert.equal(matchesFilters(slot, { modes: ['Snow Day', 'Soccar'], teamSizes: [2, 3] }), true);
});

test('le rappel part dans les 30 dernières minutes, une seule fois, jamais après le début', () => {
  const pending = { startTime: T0, announcedAt: null, remindedAt: null };
  assert.equal(reminderDue(pending, T0 - 31 * 60), false);
  assert.equal(reminderDue(pending, T0 - 30 * 60), true);
  assert.equal(reminderDue(pending, T0 - 60), true);
  assert.equal(reminderDue(pending, T0), false);
  assert.equal(reminderDue({ ...pending, remindedAt: T0 - 1800 }, T0 - 60), false);
});

test('l annonce s ouvre 3 h avant et cède la place au rappel à 30 min', () => {
  const pending = { startTime: T0, announcedAt: null, remindedAt: null };
  assert.equal(announcementDue(pending, T0 - 3 * 3600 - 1), false);
  assert.equal(announcementDue(pending, T0 - 3 * 3600), true);
  assert.equal(announcementDue(pending, T0 - 30 * 60 - 1), true);
  assert.equal(announcementDue(pending, T0 - 30 * 60), false);
  assert.equal(announcementDue({ ...pending, announcedAt: T0 - 3 * 3600 }, T0 - 3600), false);
});

test('les inscriptions ferment au début de leur tournoi', () => {
  const tournament = { startTime: T0, secondChanceTime: T0 + 900 };
  assert.equal(registrationOpen(tournament, 'main', T0 - 1), true);
  assert.equal(registrationOpen(tournament, 'main', T0), false);
  assert.equal(registrationOpen(tournament, 'secondChance', T0), true);
  assert.equal(registrationOpen(tournament, 'secondChance', T0 + 900), false);
  assert.equal(registrationOpen({ startTime: T0, secondChanceTime: null }, 'secondChance', T0 - 1), false);
});

test('le repli décale d une semaine les créneaux observés, dans la fenêtre demandée', () => {
  const lastWeek = slotsFromSchedule([
    schedule(T0 - WEEK, tournament('2v2 Soccar', T0 - WEEK, 2), tournament('2v2 Soccar (2nd Chance)', T0 - WEEK + 900, 2)),
    schedule(T0 - WEEK + 2 * 86400, tournament('3v3 Soccar', T0 - WEEK + 2 * 86400, 3)),
  ]);
  const estimates = estimateFromPreviousWeek(lastWeek, { fromS: T0 - 3600, toS: T0 + 86400 }, null);
  assert.deepEqual(estimates, [{
    key: slotKey(T0, 'Soccar', 2),
    startTime: T0,
    title: '2v2 Soccar',
    mode: 'Soccar',
    teamSize: 2,
    secondChanceTime: T0 + 900,
  }]);
});

test('le repli ne remplace jamais un créneau déjà connu par la vraie grille', () => {
  const lastWeek = slotsFromSchedule([
    schedule(T0 - WEEK, tournament('2v2 Soccar', T0 - WEEK, 2)),
    schedule(T0 - WEEK + 7200, tournament('3v3 Soccar', T0 - WEEK + 7200, 3)),
  ]);
  const estimates = estimateFromPreviousWeek(lastWeek, { fromS: T0 - 3600, toS: T0 + 86400 }, T0 + 3600);
  assert.deepEqual(estimates.map((slot) => slot.title), ['3v3 Soccar']);
});
