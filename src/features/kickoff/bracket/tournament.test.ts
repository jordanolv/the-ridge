import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARCHETYPES, DEFAULT_CAR, DEFAULT_FORMAT } from '../kickoff.rules';
import type { KickoffFormatConfig } from '../kickoff.types';
import { decisiveFinal, isGrandFinalReset, loserOf, placements, seedOrder, winnerOf, withLegacyDefaults, type KickoffEntrant } from './bracket';
import { parisDayAt, stepSchedule } from './schedule';
import { SWISS_ROUNDS, swissStandings, swissStatus } from './swiss';
import { drawEdition, drawTournament, plannedSteps, resolveStep, stepCount, type KickoffTournament } from './tournament';

const human = (id: string): KickoffEntrant => ({ id, name: `Joueur ${id}`, isBot: false, stats: ARCHETYPES[Number(id) % ARCHETYPES.length].stats, car: DEFAULT_CAR });
const SCRIPTED_ENGINE = 2;
const config = (overrides: Partial<KickoffFormatConfig> = {}): KickoffFormatConfig => ({ ...DEFAULT_FORMAT, ...overrides });

function playAll(editionId: string, tournament: KickoffTournament): KickoffTournament {
  let current = tournament;
  for (let step = 0; step < stepCount(tournament.matches); step++) current = resolveStep(editionId, current, step, SCRIPTED_ENGINE).tournament;
  return current;
}

test('ordre des têtes de série : 1 et 2 ne peuvent se croiser qu’en finale upper', () => {
  assert.deepEqual(seedOrder(8), [1, 8, 4, 5, 2, 7, 3, 6]);
  assert.deepEqual([...seedOrder(16)].sort((x, y) => x - y), Array.from({ length: 16 }, (_, i) => i + 1));
});

test('tirage : complété par des bots, les humains affrontent des bots au premier tour du Swiss', () => {
  const tournament = drawTournament('edition-1', ['1', '2', '3'].map(human), config({ bracketSize: 8 }));
  assert.equal(tournament.entrants.length, 8);
  assert.equal(tournament.entrants.filter(entrant => entrant.isBot).length, 5);
  assert.equal(new Set(tournament.entrants.map(entrant => entrant.id)).size, 8);
  const firstRound = tournament.matches.filter(match => match.stage === 'swiss');
  assert.equal(firstRound.length, 4);
  assert.ok(firstRound.every(match => match.pool === '0-0' && match.bestOf === 3));
  const isHuman = (id: string | null) => !id!.startsWith('bot:');
  for (const match of firstRound) assert.ok(!(isHuman(match.a) && isHuman(match.b)), `${match.id} oppose deux humains`);
});

test('squelette des playoffs : upper, lower, grande finale et reset, au bon passage', () => {
  const sixteen = drawTournament('e', [], config({ bracketSize: 16 })).matches;
  const count = (stage: string) => sixteen.filter(match => match.stage === stage).length;
  assert.deepEqual([count('upper'), count('lower'), count('final')], [7, 6, 2]);
  assert.equal(stepCount(sixteen), 12);
  assert.deepEqual(plannedSteps(config({ bracketSize: 16 })).slice(SWISS_ROUNDS), [
    'Quarts upper',
    'Demies upper + Lower · tour 1',
    'Finale upper + Lower · tour 2',
    'Lower · tour 3',
    'Finale lower',
    'Grande finale',
    'Reset éventuel',
  ]);
  assert.equal(plannedSteps(config({ bracketSize: 8, grandFinalReset: false })).length, 9);
  assert.equal(plannedSteps(config({ bracketSize: 8 })).length, 10);
});

test('le tirage est déterministe pour une édition donnée', () => {
  const humans = ['1', '2', '3', '4', '5'].map(human);
  assert.deepEqual(drawTournament('edition-x', humans, config()), drawTournament('edition-x', humans, config()));
  assert.notDeepEqual(drawTournament('edition-x', humans, config()).matches, drawTournament('edition-y', humans, config()).matches);
});

test('un tournoi trop petit pour les inscrits est refusé', () => {
  assert.throws(() => drawTournament('e', Array.from({ length: 9 }, (_, i) => human(String(i))), config({ bracketSize: 8 })));
});

for (const size of [8, 16] as const) {
  test(`Swiss à ${size} : 3 victoires qualifient, 3 défaites éliminent, la moitié passe, sans rematch évitable`, () => {
    for (let edition = 0; edition < 60; edition++) {
      const id = `swiss-${size}-${edition}`;
      let tournament = drawTournament(id, ['1', '2'].map(human), config({ bracketSize: size }));
      for (let step = 0; step < SWISS_ROUNDS; step++) tournament = resolveStep(id, tournament, step, SCRIPTED_ENGINE).tournament;
      const swiss = tournament.matches.filter(match => match.stage === 'swiss');
      assert.ok(swiss.every(match => match.winner), `${id} : Swiss inachevé`);
      const standings = swissStandings(tournament.entrants, swiss);
      assert.equal(standings.filter(standing => swissStatus(standing) === 'qualified').length, size / 2, id);
      assert.equal(standings.filter(standing => swissStatus(standing) === 'eliminated').length, size / 2, id);
      for (const round of new Set(swiss.map(match => match.round))) {
        const players = swiss.filter(match => match.round === round).flatMap(match => [match.a, match.b]);
        assert.equal(new Set(players).size, players.length, `${id} : un pilote joue deux fois au tour ${round}`);
      }
      const met = new Set<string>();
      for (const match of [...swiss].sort((left, right) => left.round - right.round)) {
        const pair = [match.a, match.b].sort().join('|');
        if (met.has(pair)) assert.ok(size === 8 && match.round === SWISS_ROUNDS - 1, `${id} : rematch ${match.id}`);
        met.add(pair);
      }
      const upper = tournament.matches.filter(match => match.stage === 'upper' && match.round === 0);
      assert.ok(upper.every(match => match.a && match.b && match.from.every(source => source?.take === 'played')));
      const seeded = upper.flatMap(match => [match.a!, match.b!]);
      assert.deepEqual(new Set(seeded), new Set(standings.filter(standing => swissStatus(standing) === 'qualified').map(standing => standing.id)));
    }
  });

  test(`double élimination à ${size} : chaque perdant passe en lower, deux défaites éliminent, reset si le lower gagne`, () => {
    let resets = 0;
    for (let edition = 0; edition < 40; edition++) {
      const id = `playoffs-${size}-${edition}`;
      const done = playAll(id, drawTournament(id, [], config({ bracketSize: size })));
      const playoffs = done.matches.filter(match => match.stage !== 'swiss');
      const grandFinal = playoffs.find(match => match.stage === 'final' && match.round === 0)!;
      const reset = playoffs.find(isGrandFinalReset)!;
      assert.ok(playoffs.filter(match => !isGrandFinalReset(match)).every(match => match.winner), id);
      if (grandFinal.winner === 'b') {
        resets++;
        assert.ok(reset.winner && reset.a === grandFinal.a && reset.b === grandFinal.b, `${id} : reset attendu`);
      } else {
        assert.ok(reset.skipped && !reset.winner, `${id} : reset inutile`);
      }
      const losses = new Map<string, number>();
      for (const match of playoffs.filter(match => match.winner)) losses.set(loserOf(match)!, (losses.get(loserOf(match)!) ?? 0) + 1);
      const champion = winnerOf(decisiveFinal(playoffs)!)!;
      assert.ok((losses.get(champion) ?? 0) <= 1, `${id} : le champion a perdu deux fois`);
      for (const [player, count] of losses) if (player !== champion) assert.equal(count, 2, `${id} : ${player} éliminé après ${count} défaite(s)`);
      const podium = placements(done.matches);
      assert.equal(new Set([podium.champion, podium.finalist, ...podium.semifinalists]).size, 4);
    }
    assert.ok(resets > 0, 'au moins un reset sur 40 éditions');
  });
}

test('sans option reset, la grande finale décide seule', () => {
  const done = playAll('sans-reset', drawTournament('sans-reset', [], config({ bracketSize: 8, grandFinalReset: false })));
  assert.equal(done.matches.filter(isGrandFinalReset).length, 0);
  assert.equal(decisiveFinal(done.matches)!.id, 'gf');
});

test('un passage déjà joué n’est pas rejoué', () => {
  const first = resolveStep('edition-3', drawTournament('edition-3', [], config({ bracketSize: 8 })), 0);
  const again = resolveStep('edition-3', first.tournament, 0);
  assert.equal(again.played.length, 0);
  assert.deepEqual(again.tournament, first.tournament);
});

test('plusieurs passages par jour à l’heure de Paris, y compris au changement d’heure', () => {
  const { steps, awardsAt } = stepSchedule(new Date('2026-03-27T18:00:00Z'), [18, 21], 5);
  assert.deepEqual(
    steps.map(date => date.toISOString()),
    ['2026-03-28T17:00:00.000Z', '2026-03-28T20:00:00.000Z', '2026-03-29T16:00:00.000Z', '2026-03-29T19:00:00.000Z', '2026-03-30T16:00:00.000Z'],
  );
  assert.equal(awardsAt.toISOString(), '2026-03-31T16:00:00.000Z');
  assert.equal(parisDayAt(new Date('2026-12-31T23:30:00Z'), 0, 9).toISOString(), '2027-01-01T08:00:00.000Z');
});

test('un match d’une ancienne édition (élimination directe) retrouve ses qualifiés', () => {
  const legacy = withLegacyDefaults({ id: 'r1m1', round: 1, slot: 1, bestOf: 3, a: null, b: null, wins: null, winner: null, games: [] });
  assert.equal(legacy.stage, 'upper');
  assert.equal(legacy.step, 1);
  assert.deepEqual(legacy.from, [
    { match: 'r0m2', take: 'winner' },
    { match: 'r0m3', take: 'winner' },
  ]);
});

test('reset à jouer : ni champion ni finaliste tant qu’il n’a pas de vainqueur', () => {
  for (let edition = 0; edition < 40; edition++) {
    const id = `reset-${edition}`;
    let current = drawTournament(id, [], config({ bracketSize: 8 }));
    const resetStep = current.matches.find(isGrandFinalReset)!.step;
    for (let step = 0; step < resetStep; step++) current = resolveStep(id, current, step, SCRIPTED_ENGINE).tournament;
    if (current.matches.find(match => match.stage === 'final' && match.round === 0)!.winner !== 'b') continue;
    assert.deepEqual([placements(current.matches).champion, placements(current.matches).finalist], [null, null]);
    const done = resolveStep(id, current, resetStep, SCRIPTED_ENGINE).tournament;
    assert.ok(placements(done.matches).champion);
    return;
  }
  assert.fail('aucune grande finale gagnée par le lower sur 40 éditions');
});

test('édition d’avant le Swiss : élimination directe à sa taille d’origine, ids hérités', () => {
  const humans = Array.from({ length: 20 }, (_, index) => human(String(index + 1)));
  const tournament = drawEdition('legacy-32', humans, 'single', config({ bracketSize: 32 }));
  assert.equal(tournament.entrants.length, 32);
  assert.equal(stepCount(tournament.matches), 5);
  assert.ok(tournament.matches.every(match => match.stage === 'upper' && /^r\d+m\d+$/.test(match.id)));
  assert.deepEqual([...new Set(tournament.matches.map(match => match.bestOf))], [3, 5]);
  const done = playAll('legacy-32', tournament);
  const podium = placements(done.matches);
  assert.equal(new Set([podium.champion, podium.finalist, ...podium.semifinalists]).size, 4);
});
