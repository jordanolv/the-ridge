import { test } from 'node:test';
import assert from 'node:assert/strict';
import { entrantIds, favouritePlay, playTournament, randomPlay } from './format.testing';
import type { FormatConfig } from './format.types';
import { roundRobin, roundRobinRounds, snakeGroups } from './round-robin';

for (const count of [2, 3, 4, 5, 6, 7, 8, 9, 16]) {
  for (const legs of [1, 2] as const) {
    test(`toutes-rondes à ${count}, ${legs === 1 ? 'aller' : 'aller-retour'} : chaque paire se rencontre ${legs} fois, un match par tour au plus`, () => {
      const schedule = roundRobin(count, legs);
      assert.equal(schedule.length, roundRobinRounds(count, legs));
      const meetings = new Map<string, number>();
      for (const round of schedule) {
        const players = round.flat();
        assert.equal(new Set(players).size, players.length);
        assert.equal(round.length, Math.floor(count / 2));
        for (const [home, away] of round) {
          const key = [home, away].sort().join('-');
          meetings.set(key, (meetings.get(key) ?? 0) + 1);
        }
      }
      assert.equal(meetings.size, (count * (count - 1)) / 2);
      assert.ok([...meetings.values()].every(times => times === legs));
      if (legs === 2) {
        const homes = schedule.flat().map(([home, away]) => `${home}>${away}`);
        assert.equal(new Set(homes).size, homes.length, 'le retour inverse les côtés');
      }
    });
  }
}

test('groupes en serpentin : 1, 8, 9, 16 dans le groupe A sur 16 joueurs et 4 groupes', () => {
  const groups = snakeGroups(
    Array.from({ length: 16 }, (_, index) => index + 1),
    4,
  );
  assert.deepEqual(groups, [
    [1, 8, 9, 16],
    [2, 7, 10, 15],
    [3, 6, 11, 14],
    [4, 5, 12, 13],
  ]);
  assert.deepEqual(
    snakeGroups([1, 2, 3, 4, 5, 6, 7], 2).map(group => group.length),
    [3, 4],
  );
});

const groupsThenSingle = (groups: number, qualifiersPerGroup: number): FormatConfig => ({
  phases: [
    { kind: 'groups', groups, qualifiersPerGroup, legs: 1, bestOf: 3 },
    { kind: 'single-elimination', bestOf: 3, finalBestOf: 5 },
  ],
  tiebreaks: ['head-to-head', 'game-diff'],
});

test('groupes → élimination simple : les premiers de groupe sont têtes de série et ne se croisent qu’en finale', () => {
  const { matches } = playTournament(groupsThenSingle(2, 2), entrantIds(8), favouritePlay);
  const groupMatches = matches.filter(match => match.stage === 'group');
  assert.equal(groupMatches.length, 2 * 6);
  const opening = matches.filter(match => match.phase === 1 && match.round === 0);
  assert.deepEqual(
    opening.map(match => [match.a, match.b]),
    [
      ['p1', 'p4'],
      ['p2', 'p3'],
    ],
  );
  const final = matches.find(match => match.phase === 1 && match.round === 1)!;
  assert.deepEqual([final.a, final.b], ['p1', 'p2']);
});

test('groupes impairs (10 joueurs en 3 groupes) : chacun affronte tous les membres de son groupe', () => {
  const { matches } = playTournament(groupsThenSingle(3, 2), entrantIds(10), randomPlay('odd-groups'));
  const groupMatches = matches.filter(match => match.stage === 'group');
  assert.equal(groupMatches.length, 6 + 3 + 3);
  for (const group of [0, 1, 2]) {
    const own = groupMatches.filter(match => match.group === group);
    const members = new Set(own.flatMap(match => [match.a, match.b]));
    for (const id of members) assert.equal(own.filter(match => match.a === id || match.b === id).length, members.size - 1);
  }
  assert.equal(matches.filter(match => match.phase === 1).length, 5);
  assert.ok(matches.every(match => match.winner));
});

test('groupes : la confrontation directe départage deux joueurs à égalité', () => {
  const format: FormatConfig = {
    phases: [
      { kind: 'groups', groups: 2, qualifiersPerGroup: 1, legs: 1, bestOf: 1 },
      { kind: 'single-elimination', bestOf: 1, finalBestOf: 1 },
    ],
    tiebreaks: ['head-to-head'],
  };
  const beats: Record<string, string> = { 'p1-p5': 'p5', 'p4-p5': 'p4', 'p4-p8': 'p8' };
  const { matches } = playTournament(format, entrantIds(8), function* (match) {
    const key = [match.a, match.b].sort().join('-');
    const winner = beats[key] ? (beats[key] === match.a ? 'a' : 'b') : Number(match.a.slice(1)) < Number(match.b.slice(1)) ? 'a' : 'b';
    return { wins: winner === 'a' ? [1, 0] : [0, 1], winner, games: [], replays: [] };
  });
  const groupA = matches.filter(match => match.group === 0).flatMap(match => [match.a, match.b]);
  assert.deepEqual([...new Set(groupA)].sort(), ['p1', 'p4', 'p5', 'p8']);
  const final = matches.find(match => match.phase === 1)!;
  assert.deepEqual([final.a, final.b], ['p2', 'p5'], 'p5 passe devant p1 (2-1 tous deux) grâce à leur confrontation');
});

test('ligue aller-retour seule : tout le monde se rencontre deux fois, le classement donne le podium', () => {
  const format: FormatConfig = { phases: [{ kind: 'league', legs: 2, qualifiers: 4, bestOf: 1 }], tiebreaks: ['head-to-head'] };
  const { matches, stepsPlayed } = playTournament(format, entrantIds(5), favouritePlay);
  assert.equal(stepsPlayed, 10);
  assert.equal(matches.length, 20);
  assert.ok(matches.every(match => match.stage === 'league' && match.winner));
});
