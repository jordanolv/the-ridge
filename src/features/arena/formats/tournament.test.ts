import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FORMAT_PRESETS, validateFormat } from './format.rules';
import { entrantIds, favouritePlay, playTournament, randomPlay } from './format.testing';
import type { FormatConfig } from './format.types';
import { planFormat, plannedStepCount } from './phases';
import { decidingMatches, drawFormat, matchCode, matchRoundName, placements, stepNames } from './tournament';

const rlcs = (size: number, grandFinalReset = true): FormatConfig => ({
  phases: [
    { kind: 'swiss', wins: 3, qualifiers: size / 2, bestOf: 3 },
    { kind: 'double-elimination', bestOf: 5, grandFinalReset },
  ],
  tiebreaks: ['game-diff'],
});

test('suisse → double élimination à 16 : 5 passages de Swiss puis 7 de playoffs', () => {
  assert.deepEqual(stepNames({ format: rlcs(16), entrants: entrantIds(16) }), [
    'Swiss · tour 1',
    'Swiss · tour 2',
    'Swiss · tour 3',
    'Swiss · tour 4',
    'Swiss · tour 5',
    'Quarts upper',
    'Demies upper + Lower · tour 1',
    'Finale upper + Lower · tour 2',
    'Lower · tour 3',
    'Finale lower',
    'Grande finale',
    'Reset éventuel',
  ]);
  assert.equal(plannedStepCount(planFormat(rlcs(8, false), 8)), 9);
  assert.equal(plannedStepCount(planFormat(rlcs(8), 8)), 10);
});

test('suisse → double élimination : les qualifiés entrent dans l’ordre du classement suisse', () => {
  const { history, matches } = playTournament(rlcs(16), entrantIds(16), randomPlay('seeding'));
  const afterSwiss = history[4];
  const upper = afterSwiss.filter(match => match.stage === 'upper' && match.round === 0);
  assert.ok(upper.every(match => match.a && match.b), 'les playoffs sont remplies au dernier tour du Swiss');
  const swiss = afterSwiss.filter(match => match.stage === 'swiss');
  const wins = (id: string) => swiss.filter(match => (match.winner === 'a' ? match.a : match.b) === id).length;
  assert.ok(upper.every(match => wins(match.a!) === 3 && wins(match.b!) === 3));
  assert.equal(wins(upper[0].a!), 3);
  const lastSwissMatch = (id: string) => swiss.filter(match => match.a === id || match.b === id).sort((left, right) => right.round - left.round)[0].id;
  for (const match of upper) assert.deepEqual(match.from, [{ match: lastSwissMatch(match.a!), take: 'played' }, { match: lastSwissMatch(match.b!), take: 'played' }]);
  assert.ok(placements({ format: rlcs(16), entrants: entrantIds(16), matches }).champion);
});

for (const preset of FORMAT_PRESETS) {
  for (const size of [8, 9, 12, 13, 16]) {
    const format: FormatConfig = {
      ...preset.format,
      phases: preset.format.phases.map(phase => (phase.kind === 'swiss' ? { ...phase, qualifiers: Math.floor(size / 2) } : phase.kind === 'groups' ? { ...phase, groups: size >= 12 ? 4 : 2 } : phase)),
    };
    const check = validateFormat(format, size);
    if (!check.ok) continue;
    test(`${preset.label} à ${size} : chaque passage prévu se joue et le podium sort`, () => {
      const state = { format, entrants: entrantIds(size) };
      const { matches } = playTournament(format, state.entrants, randomPlay(`${preset.id}${size}`));
      const steps = plannedStepCount(planFormat(format, size));
      assert.ok(matches.every(match => match.step < steps));
      assert.ok(matches.every(match => match.winner || match.skipped), 'tous les matchs se jouent');
      const podium = placements({ ...state, matches });
      assert.ok(podium.champion && podium.finalist && podium.champion !== podium.finalist);
      assert.equal(new Set(matches.map(match => match.id)).size, matches.length, 'ids uniques');
      assert.ok(decidingMatches({ ...state, matches }).length > 0);
      for (const match of matches) assert.ok(matchRoundName({ ...state, matches }, match).length > 0 && matchCode(match).length > 0);
    });
  }
}

test('ligue → playoffs : le premier de la ligue affronte le quatrième', () => {
  const format = FORMAT_PRESETS.find(preset => preset.id === 'league-playoffs')!.format;
  const { matches } = playTournament(format, entrantIds(6), favouritePlay);
  const semis = matches.filter(match => match.phase === 1 && match.round === 0);
  assert.deepEqual(
    semis.map(match => [match.a, match.b]),
    [
      ['p1', 'p4'],
      ['p2', 'p3'],
    ],
  );
  assert.deepEqual(placements({ format, entrants: entrantIds(6), matches }), { champion: 'p1', finalist: 'p2', semifinalists: ['p4', 'p3'] });
});

test('ligue seule : le podium suit le classement, rien avant la dernière journée', () => {
  const format = FORMAT_PRESETS.find(preset => preset.id === 'league')!.format;
  const entrants = entrantIds(6);
  const { matches, history } = playTournament(format, entrants, favouritePlay);
  assert.deepEqual(placements({ format, entrants, matches: history[history.length - 2] }).champion, null);
  assert.deepEqual(placements({ format, entrants, matches }), { champion: 'p1', finalist: 'p2', semifinalists: ['p3', 'p4'] });
});

test('ligue en dernière phase : chaque match joué décide du podium, pas seulement la dernière journée', () => {
  const format = FORMAT_PRESETS.find(preset => preset.id === 'league')!.format;
  const entrants = entrantIds(5);
  const { matches } = playTournament(format, entrants, favouritePlay);
  const deciding = decidingMatches({ format, entrants, matches });
  assert.deepEqual(deciding.map(match => match.id).sort(), matches.filter(match => !match.bye).map(match => match.id).sort());
  assert.ok(new Set(deciding.map(match => match.round)).size > 1);
});

test('le tirage est déterministe et ne joue rien', () => {
  const format = rlcs(16);
  assert.deepEqual(drawFormat(format, entrantIds(16)), drawFormat(format, entrantIds(16)));
  assert.ok(drawFormat(format, entrantIds(16)).every(match => !match.winner));
});

test('validation du format', () => {
  const error = (format: unknown, size: number) => {
    const check = validateFormat(format, size);
    return check.ok ? null : check.error;
  };
  assert.equal(error(rlcs(16), 16), null);
  assert.match(error({ phases: [], tiebreaks: [] }, 8)!, /phases/);
  assert.match(error({ phases: [{ kind: 'single-elimination', bestOf: 3, finalBestOf: 5 }, { kind: 'league', legs: 1, qualifiers: 2, bestOf: 3 }], tiebreaks: [] }, 8)!, /termine/);
  assert.match(error({ phases: [{ kind: 'groups', groups: 4, qualifiersPerGroup: 2, legs: 1, bestOf: 3 }], tiebreaks: [] }, 16)!, /suivie/);
  assert.match(error({ phases: [{ kind: 'groups', groups: 4, qualifiersPerGroup: 2, legs: 1, bestOf: 3 }, { kind: 'single-elimination', bestOf: 3, finalBestOf: 5 }], tiebreaks: [] }, 8)!, /au moins 3/);
  assert.match(error({ phases: [{ kind: 'swiss', wins: 3, qualifiers: 8, bestOf: 2 }], tiebreaks: [] }, 16)!, /mal réglée/);
  assert.match(error({ phases: [{ kind: 'swiss', wins: 3, qualifiers: 16, bestOf: 3 }, { kind: 'double-elimination', bestOf: 3, grandFinalReset: true }], tiebreaks: [] }, 16)!, /qualifiés/);
  assert.match(error({ phases: [{ kind: 'league', legs: 2, qualifiers: 4, bestOf: 3 }], tiebreaks: [] }, 32)!, /passages/);
  assert.match(error({ phases: [{ kind: 'league', legs: 1, qualifiers: 4, bestOf: 3 }], tiebreaks: ['buchholz', 'buchholz'] }, 8)!, /Départages/);
  assert.match(error(rlcs(16), 64)!, /participants/);
});
