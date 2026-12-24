import { test } from 'node:test';
import assert from 'node:assert/strict';
import { entrantIds, favouritePlay, playTournament, randomPlay } from './format.testing';
import type { ArenaMatch, FormatConfig } from './format.types';
import { rankStandings, standingsOf } from './ranking';
import { qualifiesByRecord, swissRoundCount, swissStatus } from './swiss';

const swissOnly = (wins = 3, qualifiers = 8): FormatConfig => ({ phases: [{ kind: 'swiss', wins, qualifiers, bestOf: 3 }], tiebreaks: ['game-diff'] });

function rounds(matches: readonly ArenaMatch[]): ArenaMatch[][] {
  const result: ArenaMatch[][] = [];
  for (const match of matches) (result[match.round] ??= []).push(match);
  return result;
}

test('suisse à 16 : premier tour tête de série i contre i + 8, puis appariements à bilan égal', () => {
  const { matches, history } = playTournament(swissOnly(), entrantIds(16), randomPlay('s16'));
  const opening = rounds(history[0])[0];
  assert.deepEqual(
    opening.map(match => [match.a, match.b]),
    entrantIds(8).map((id, index) => [id, `p${index + 9}`]),
  );
  assert.ok(opening.every(match => match.pool === '0-0'));
  for (const round of rounds(matches).slice(1, 3)) assert.ok(round.every(match => !match.pool!.includes('·')), 'les tours 2 et 3 restent dans un même bilan');
});

for (const salt of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']) {
  test(`suisse à 16 (${salt}) : aucun rematch, 8 qualifiés à 3 victoires, 8 éliminés à 3 défaites`, () => {
    const { matches } = playTournament(swissOnly(), entrantIds(16), randomPlay(salt));
    const pairs = matches.map(match => [match.a, match.b].sort().join('-'));
    assert.equal(new Set(pairs).size, pairs.length);
    const standings = standingsOf(entrantIds(16), matches);
    assert.equal(standings.filter(standing => swissStatus(standing, 3) === 'qualified').length, 8);
    assert.equal(standings.filter(standing => swissStatus(standing, 3) === 'eliminated').length, 8);
  });
}

for (const size of [5, 6, 7, 9, 10, 11, 12, 13, 14, 15, 20, 24]) {
  test(`suisse à ${size} : chacun joue ou est exempté une fois par tour tant qu’il est en lice, et tout le monde finit`, () => {
    for (const salt of ['x', 'y', 'z']) {
      const { matches } = playTournament(swissOnly(3, Math.floor(size / 2)), entrantIds(size), randomPlay(`${size}${salt}`));
      for (const round of rounds(matches)) {
        const seen = round.flatMap(match => [match.a, match.b]).filter(Boolean);
        assert.equal(new Set(seen).size, seen.length, 'personne ne joue deux fois le même tour');
        assert.ok(round.filter(match => match.bye).length <= 1);
      }
      assert.ok(matches.length > 0 && Math.max(...matches.map(match => match.round)) < swissRoundCount({ wins: 3 }));
      const standings = standingsOf(entrantIds(size), matches);
      assert.ok(standings.every(standing => swissStatus(standing, 3) !== 'active'), 'plus personne en lice après le dernier tour');
      assert.ok(standings.every(standing => standing.byes <= 1), 'une exemption au plus par joueur');
    }
  });
}

test('suisse : l’exemption tombe sur le moins bien classé et compte comme une victoire', () => {
  const { history } = playTournament(swissOnly(2, 3), entrantIds(7), favouritePlay);
  const bye = history[0].find(match => match.bye)!;
  assert.equal(bye.a, 'p7');
  assert.equal(bye.winner, 'a');
  assert.equal(standingsOf(entrantIds(7), history[0]).find(standing => standing.id === 'p7')!.wins, 1);
});

test('suisse : un tour suivant dépend du match précédent de chaque joueur', () => {
  const { matches } = playTournament(swissOnly(), entrantIds(8), randomPlay('from'));
  for (const match of matches.filter(candidate => candidate.round > 0)) {
    for (const source of match.from.filter(Boolean)) {
      assert.equal(source!.take, 'played');
      const feeder = matches.find(candidate => candidate.id === source!.match)!;
      assert.equal(feeder.round, Math.max(...matches.filter(other => other.round < match.round && (other.a === (source === match.from[0] ? match.a : match.b) || other.b === (source === match.from[0] ? match.a : match.b))).map(other => other.round)));
    }
  }
});

test('suisse 2 victoires : 3 tours au plus', () => {
  const { matches, stepsPlayed } = playTournament(swissOnly(2, 4), entrantIds(8), randomPlay('two'));
  assert.equal(stepsPlayed, 3);
  assert.ok(matches.every(match => match.step < 3));
});

test('Buchholz : un adversaire rencontré plusieurs fois compte à chaque rencontre', () => {
  const ids = entrantIds(6);
  const { matches } = playTournament({ ...swissOnly(4, 2), tiebreaks: ['buchholz'] }, ids, randomPlay('1'));
  const standings = standingsOf(ids, matches);
  const wins = new Map(standings.map(standing => [standing.id, standing.wins]));
  const buchholz = (id: string) => standings.find(standing => standing.id === id)!.opponents.reduce((sum, opponent) => sum + wins.get(opponent)!, 0);
  const [p5, p6] = ['p5', 'p6'].map(id => standings.find(standing => standing.id === id)!);
  assert.deepEqual([p5.wins, p5.losses, p6.wins, p6.losses], [4, 2, 4, 2]);
  assert.ok(p5.opponents.length > new Set(p5.opponents).size || p6.opponents.length > new Set(p6.opponents).size, 'un rematch a eu lieu');
  assert.deepEqual([buchholz('p5'), buchholz('p6')], [20, 22]);
  const ranked = rankStandings(standings, ['buchholz'], matches).map(standing => standing.id);
  assert.ok(ranked.indexOf('p6') < ranked.indexOf('p5'));
});

for (const [size, wins] of [[8, 2], [8, 3], [16, 3]] as const) {
  test(`suisse à ${size}, ${wins} victoires, moitié qualifiée : se qualifier = atteindre ${wins} victoires`, () => {
    const phase = { wins, qualifiers: size / 2 };
    assert.ok(qualifiesByRecord(phase, size));
    for (let salt = 0; salt < 200; salt++) {
      const ids = entrantIds(size);
      const { matches } = playTournament({ phases: [{ kind: 'swiss', ...phase, bestOf: 3 }, { kind: 'single-elimination', bestOf: 3, finalBestOf: 3 }], tiebreaks: ['game-diff'] }, ids, randomPlay(`record${salt}`));
      const standings = standingsOf(ids, matches.filter(match => match.phase === 0));
      const bracket = new Set(matches.filter(match => match.phase === 1).flatMap(match => [match.a, match.b]));
      assert.deepEqual(standings.filter(standing => standing.wins === wins).map(standing => standing.id).sort(), [...bracket].filter(Boolean).sort() as string[]);
    }
  });
}

test('suisse où le classement départage les qualifiés : la qualification ne se lit pas sur le seul bilan', () => {
  assert.equal(qualifiesByRecord({ wins: 2, qualifiers: 3 }, 8), false);
  assert.equal(qualifiesByRecord({ wins: 3, qualifiers: 6 }, 12), false);
  assert.equal(qualifiesByRecord({ wins: 4, qualifiers: 16 }, 32), false);
});
