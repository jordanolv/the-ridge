import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARCHETYPES, DEFAULT_CAR } from '../kickoff.rules';
import { drawBracket, placements, resolveRound, seedOrder, type KickoffEntrant } from './bracket';
import { parisDayAt, roundSchedule } from './schedule';

const human = (id: string): KickoffEntrant => ({ id, name: `Joueur ${id}`, isBot: false, stats: ARCHETYPES[0].stats, car: DEFAULT_CAR });

test('ordre des têtes de série : 1 et 2 ne peuvent se croiser qu’en finale', () => {
  assert.deepEqual(seedOrder(8), [1, 8, 4, 5, 2, 7, 3, 6]);
  assert.equal(seedOrder(32).length, 32);
  assert.deepEqual([...seedOrder(16)].sort((x, y) => x - y), Array.from({ length: 16 }, (_, i) => i + 1));
});

test('le tableau est complété par des bots, et les humains les affrontent en premier', () => {
  const bracket = drawBracket('edition-1', ['1', '2', '3'].map(human), 8);
  assert.equal(bracket.entrants.length, 8);
  assert.equal(bracket.entrants.filter(entrant => entrant.isBot).length, 5);
  assert.equal(new Set(bracket.entrants.map(entrant => entrant.id)).size, 8);
  const firstRound = bracket.matches.filter(match => match.round === 0);
  assert.equal(firstRound.length, 4);
  const isHuman = (id: string | null) => !id!.startsWith('bot:');
  for (const match of firstRound) assert.ok(!(isHuman(match.a) && isHuman(match.b)), `${match.id} oppose deux humains`);
  assert.equal(bracket.matches.length, 7);
  assert.equal(bracket.matches.find(match => match.round === 2)!.bestOf, 5);
  assert.equal(bracket.matches.find(match => match.round === 0)!.bestOf, 3);
});

test('le tirage est déterministe pour une édition donnée', () => {
  const humans = ['1', '2', '3', '4', '5'].map(human);
  assert.deepEqual(drawBracket('edition-x', humans, 16), drawBracket('edition-x', humans, 16));
  assert.notDeepEqual(drawBracket('edition-x', humans, 16).matches, drawBracket('edition-y', humans, 16).matches);
});

test('un tableau trop petit pour les inscrits est refusé', () => {
  assert.throws(() => drawBracket('e', Array.from({ length: 9 }, (_, i) => human(String(i))), 8));
});

test('résoudre les tours fait avancer les vainqueurs jusqu’au champion', () => {
  let bracket = drawBracket('edition-2', ['1', '2'].map(human), 8);
  const allGames: string[] = [];
  for (let round = 0; round < 3; round++) {
    const result = resolveRound('edition-2', bracket, round);
    bracket = result.bracket;
    allGames.push(...result.played.map(game => `${game.matchId}:${game.replay.index}`));
    for (const match of bracket.matches.filter(match => match.round === round)) {
      assert.ok(match.winner);
      assert.equal(Math.max(...match.wins!), Math.ceil(match.bestOf / 2));
      assert.equal(match.games.length, match.wins![0] + match.wins![1]);
    }
    for (const match of bracket.matches.filter(match => match.round === round + 1)) assert.ok(match.a && match.b);
  }
  assert.equal(new Set(allGames).size, allGames.length);
  const podium = placements(bracket.matches);
  assert.ok(podium.champion && podium.finalist);
  assert.notEqual(podium.champion, podium.finalist);
  assert.equal(podium.semifinalists.length, 2);
});

test('un tour déjà joué n’est pas rejoué', () => {
  const first = resolveRound('edition-3', drawBracket('edition-3', [], 8), 0);
  const again = resolveRound('edition-3', first.bracket, 0);
  assert.equal(again.played.length, 0);
  assert.deepEqual(again.bracket, first.bracket);
});

test('les tours tombent chaque jour à l’heure de Paris, y compris au changement d’heure', () => {
  const startsAt = new Date('2026-03-27T18:00:00Z');
  const { rounds, awardsAt } = roundSchedule(startsAt, 21, 3);
  assert.deepEqual(rounds.map(date => date.toISOString()), ['2026-03-28T20:00:00.000Z', '2026-03-29T19:00:00.000Z', '2026-03-30T19:00:00.000Z']);
  assert.equal(awardsAt.toISOString(), '2026-03-31T19:00:00.000Z');
  assert.equal(parisDayAt(new Date('2026-12-31T23:30:00Z'), 0, 9).toISOString(), '2027-01-01T08:00:00.000Z');
});
