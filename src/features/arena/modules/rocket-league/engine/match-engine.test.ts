import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARCHETYPES } from '../rocket-league.rules';
import { ENGINE_VERSION, FIELD, REGULATION_SECONDS, simulateGame, simulateOutcome, simulateSeries, type EnginePlayer } from './match-engine';
import { ARENA } from './physics/constants';
import { hashSeed } from '../../../rng';
import { KICKOFF_CAR_ACTIONS, KICKOFF_HITBOXES, type KickoffStats } from '../rocket-league.types';

const player = (id: string, name = id): EnginePlayer => ({ name, stats: ARCHETYPES.find(archetype => archetype.id === id)!.stats });
const SCRIPTED_ENGINE = 2;
const SHORT_GAME = 150;
const ENGINES = [
  { version: SCRIPTED_ENGINE, games: 300, gameSeconds: REGULATION_SECONDS },
  { version: ENGINE_VERSION, games: 60, gameSeconds: REGULATION_SECONDS },
  { version: ENGINE_VERSION, games: 60, gameSeconds: SHORT_GAME },
] as const;

test('même graine, mêmes joueurs : la manche est rejouée à l’identique', () => {
  const first = simulateGame(1234, 0, player('buteur'), player('muraille'));
  const second = simulateGame(1234, 0, player('buteur'), player('muraille'));
  assert.deepEqual(first, second);
});

test('une graine différente donne une autre manche', () => {
  const first = simulateGame(1, 0, player('buteur'), player('muraille'));
  const second = simulateGame(2, 0, player('buteur'), player('muraille'));
  assert.notDeepEqual(first.keyframes, second.keyframes);
});

test('une manche se termine toujours sur un vainqueur, avec un score cohérent avec les événements', () => {
  for (const engine of ENGINES) for (let seed = 0; seed < engine.games; seed++) {
    const game = simulateGame(seed, 0, player('voltigeur'), player('demolisseur'), engine.version, engine.gameSeconds);
    assert.notEqual(game.score[0], game.score[1]);
    const goals = game.events.filter(event => event.kind === 'goal');
    assert.equal(goals.filter(goal => goal.side === 'a').length, game.score[0]);
    assert.equal(goals.filter(goal => goal.side === 'b').length, game.score[1]);
    assert.equal(game.stats.a.goals, game.score[0]);
    assert.equal(game.stats.b.goals, game.score[1]);
    assert.equal(game.events[game.events.length - 1].kind, 'end');
    assert.equal(game.regulation, engine.gameSeconds);
    if (game.overtime) {
      assert.ok(game.duration >= engine.gameSeconds);
      assert.ok(game.events.some(event => event.kind === 'overtime'));
    }
  }
});

test('la prolongation est un but en or : rien ne se passe après le but décisif', () => {
  for (const engine of ENGINES) for (let seed = 0; seed < engine.games * 1.5; seed++) {
    const game = simulateGame(seed, 0, player('polyvalent'), player('polyvalent'), engine.version, engine.gameSeconds);
    if (!game.overtime) continue;
    const decisive = game.events.filter(event => event.kind === 'goal').pop()!;
    assert.ok(decisive.t >= engine.gameSeconds);
    assert.deepEqual(
      game.events.filter(event => event.t > decisive.t).map(event => event.kind),
      ['end'],
    );
  }
});

test('le temps avance et la balle reste sur le terrain', () => {
  for (const engine of ENGINES) {
    const game = simulateGame(99, 0, player('buteur'), player('voltigeur'), engine.version, engine.gameSeconds);
    for (let i = 1; i < game.keyframes.length; i++) assert.ok(game.keyframes[i].t >= game.keyframes[i - 1].t);
    for (const frame of game.keyframes) {
      assert.ok(Math.abs(frame.ball[0]) <= FIELD.halfLength + ARENA.goalDepth);
      assert.ok(Math.abs(frame.ball[1]) <= FIELD.halfWidth);
      for (const car of [frame.a, frame.b]) assert.ok(Math.abs(car[0]) <= FIELD.halfLength && Math.abs(car[1]) <= FIELD.halfWidth);
    }
  }
});

const BALANCED_ENGINES = [
  { version: SCRIPTED_ENGINE, gameSeconds: REGULATION_SECONDS },
  { version: ENGINE_VERSION, gameSeconds: REGULATION_SECONDS },
  { version: ENGINE_VERSION, gameSeconds: SHORT_GAME },
] as const;

test('aucun archétype ne domine : chaque duel reste entre 35 % et 65 % de victoires', () => {
  const runs = 300;
  for (const { version, gameSeconds } of BALANCED_ENGINES) for (const left of ARCHETYPES) {
    for (const right of ARCHETYPES) {
      if (left.id >= right.id) continue;
      let wins = 0;
      for (let i = 0; i < runs; i++) {
        const swap = i % 2 === 1;
        const game = simulateOutcome(hashSeed(left.id, right.id, i), 0, player(swap ? right.id : left.id), player(swap ? left.id : right.id), version, gameSeconds);
        const leftWon = swap ? game.score[1] > game.score[0] : game.score[0] > game.score[1];
        if (leftWon) wins++;
      }
      const rate = wins / runs;
      assert.ok(rate > 0.35 && rate < 0.65, `v${version} (${gameSeconds} s), ${left.id} contre ${right.id} : ${(rate * 100).toFixed(0)} %`);
    }
  }
});

test('le joueur rapide gagne plus de kickoffs, le démolisseur fait plus de démos', () => {
  let kickoffs = 0;
  let opponentKickoffs = 0;
  let demos = 0;
  let opponentDemos = 0;
  for (const engine of ENGINES) for (let seed = 0; seed < engine.games; seed++) {
    const game = simulateGame(seed, 0, player('buteur'), player('muraille'), engine.version, engine.gameSeconds);
    kickoffs += game.stats.a.kickoffsWon;
    opponentKickoffs += game.stats.b.kickoffsWon;
    const brawl = simulateGame(seed, 0, player('demolisseur'), player('voltigeur'), engine.version, engine.gameSeconds);
    demos += brawl.stats.a.demos;
    opponentDemos += brawl.stats.b.demos;
  }
  assert.ok(kickoffs > opponentKickoffs);
  assert.ok(demos > opponentDemos);
});

test('un BO3 s’arrête à deux victoires, un BO5 à trois', () => {
  for (let seed = 0; seed < 50; seed++) {
    const bo3 = simulateSeries(seed, 3, player('buteur'), player('muraille'), SCRIPTED_ENGINE);
    assert.equal(Math.max(...bo3.wins), 2);
    assert.ok(bo3.games.length >= 2 && bo3.games.length <= 3);
    const bo5 = simulateSeries(seed, 5, player('buteur'), player('muraille'), SCRIPTED_ENGINE);
    assert.equal(Math.max(...bo5.wins), 3);
    assert.ok(bo5.games.length >= 3 && bo5.games.length <= 5);
    assert.equal(bo5.winner, bo5.wins[0] === 3 ? 'a' : 'b');
  }
});

test('les commentaires citent les joueurs par leur nom', () => {
  const game = simulateGame(7, 0, player('buteur', 'Alpha'), player('muraille', 'Bravo'));
  const kickoff = game.events.find(event => event.kind === 'kickoff')!;
  assert.match(kickoff.text, kickoff.side === 'a' ? /Alpha/ : /Bravo/);
  assert.match(game.events[game.events.length - 1].text, /Alpha|Bravo/);
});

const BALANCED: KickoffStats = { speed: 6, shooting: 6, aerial: 6, defense: 6, demo: 6 };

test('aucun gabarit ne domine : à pilote égal, chaque duel reste entre 42 % et 58 %', () => {
  const runs = 400;
  for (const { version, gameSeconds } of BALANCED_ENGINES) for (const left of KICKOFF_HITBOXES) {
    for (const right of KICKOFF_HITBOXES) {
      if (left >= right) continue;
      let wins = 0;
      for (let i = 0; i < runs; i++) {
        const swap = i % 2 === 1;
        const first: EnginePlayer = { name: left, stats: BALANCED, car: { body: left } };
        const second: EnginePlayer = { name: right, stats: BALANCED, car: { body: right } };
        const game = simulateOutcome(hashSeed('gabarit', left, right, i), 0, swap ? second : first, swap ? first : second, version, gameSeconds);
        if (swap ? game.score[1] > game.score[0] : game.score[0] > game.score[1]) wins++;
      }
      const rate = wins / runs;
      assert.ok(rate > 0.42 && rate < 0.58, `v${version} (${gameSeconds} s), ${left} contre ${right} : ${(rate * 100).toFixed(0)} %`);
    }
  }
});

test('la Fennec partage le gabarit Octane : même graine, même manche', () => {
  const octane = simulateGame(77, 0, { name: 'A', stats: BALANCED, car: { body: 'octane' } }, player('muraille'));
  const fennec = simulateGame(77, 0, { name: 'A', stats: BALANCED, car: { body: 'fennec' } }, player('muraille'));
  assert.deepEqual(fennec, octane);
});

test('moteur scripté : chaque but est précédé d’une touche du buteur, et les gestes restent dans le vocabulaire connu', () => {
  for (let seed = 0; seed < 40; seed++) {
    const game = simulateGame(seed, 0, player('voltigeur'), player('demolisseur'), SCRIPTED_ENGINE);
    for (const goal of game.events.filter(event => event.kind === 'goal')) {
      const arrival = game.keyframes.findLast(frame => frame.t <= goal.t);
      assert.equal(arrival?.touch, goal.side, `graine ${seed}, but à ${goal.t}`);
    }
    for (const frame of game.keyframes) {
      for (const action of Object.values(frame.act ?? {})) assert.ok(KICKOFF_CAR_ACTIONS.includes(action));
    }
  }
});

test('édition lancée avant les gabarits (moteur v1) : la carrosserie ne change pas les buts', () => {
  const muraille = player('muraille');
  for (let seed = 0; seed < 20; seed++) {
    const dominus = simulateSeries(seed, 5, { ...player('buteur', 'A'), car: { body: 'dominus' } }, muraille, 1);
    const sansGabarit = simulateSeries(seed, 5, player('buteur', 'A'), muraille, 1);
    assert.deepEqual(dominus, sansGabarit);
  }
});

test('moteur physique : chaque but suit une touche, presque toujours du buteur, et la balle franchit la ligne entre les poteaux', () => {
  let goals = 0;
  let byScorer = 0;
  for (let seed = 0; seed < 40; seed++) {
    const game = simulateGame(seed, 0, player('voltigeur'), player('demolisseur'), ENGINE_VERSION);
    for (const goal of game.events.filter(event => event.kind === 'goal')) {
      const touch = game.keyframes.findLast(frame => frame.t <= goal.t && frame.touch);
      assert.ok(touch, `graine ${seed}, but à ${goal.t} sans touche`);
      goals++;
      if (touch.touch === goal.side) byScorer++;
      const crossing = game.keyframes.find(frame => frame.t >= goal.t)!;
      assert.ok(Math.abs(crossing.ball[1]) < ARENA.goalHalfWidth && crossing.ball[2] < ARENA.goalHeight, `graine ${seed}, but à ${goal.t} hors du cadre`);
    }
    for (const frame of game.keyframes) {
      for (const action of Object.values(frame.act ?? {})) assert.ok(KICKOFF_CAR_ACTIONS.includes(action));
    }
  }
  assert.ok(byScorer >= goals * 0.95, `${byScorer} buts sur ${goals} touchés en dernier par le buteur`);
});
