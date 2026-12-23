import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HAZARDS, PLAYER_SIZE, STEP_SECONDS } from './constants';
import { avalancheSlab, createHazards, stepHazards, windForce, type HazardEvent } from './hazards';
import { generateLevel, type ZoneKind } from './level';
import { createPlayer, NO_INPUT } from './player';
import { createRng } from './rng';
import { createWorld, stepWorld } from './world';

const level = generateLevel(1);
const openSky = { ...level, blocks: [] };
const zone = (kind: ZoneKind) => level.zones.find(z => z.kind === kind)!;
const playerIn = (kind: ZoneKind) => createPlayer(200, (zone(kind).top + zone(kind).bottom) / 2);

function simulate(seconds: number, step: (events: HazardEvent[]) => boolean | void) {
  const events: HazardEvent[] = [];
  for (let i = 0; i < seconds / STEP_SECONDS; i++) if (step(events)) break;
  return events;
}

test('une pierre qui tombe sur le grimpeur le décroche et l’étourdit', () => {
  const player = playerIn('cliff');
  player.mode = 'cling';
  const state = createHazards();
  state.nextRockIn = 99;
  state.rocks.push({ id: 0, x: player.x + PLAYER_SIZE.w / 2, y: player.y - 40, r: 8, vy: 0, warning: 0 });
  const events = simulate(1, events => {
    stepHazards(state, openSky, player, createRng(1), STEP_SECONDS, events);
    return events.length > 0;
  });
  assert.equal(events[0]?.kind, 'rock-hit');
  assert.equal(player.mode, 'air');
  assert.ok(player.stun > 0);
  assert.equal(state.rocks.length, 0);
});

test("une pierre ne frappe qu'après son signal d'alerte", () => {
  const player = playerIn('cliff');
  const state = createHazards();
  state.nextRockIn = 99;
  state.rocks.push({ id: 0, x: player.x + PLAYER_SIZE.w / 2, y: player.y + 10, r: 8, vy: 0, warning: HAZARDS.rockWarningSeconds });
  stepHazards(state, level, player, createRng(1), STEP_SECONDS, []);
  assert.equal(player.stun, 0);
});

test('les pierres ne tombent que dans la falaise', () => {
  const rng = createRng(3);
  const inCliff = createHazards();
  const elsewhere = createHazards();
  const climber = playerIn('cliff');
  const walker = playerIn('foothills');
  simulate(5, events => {
    stepHazards(inCliff, level, climber, rng, STEP_SECONDS, events);
    stepHazards(elsewhere, level, walker, rng, STEP_SECONDS, events);
  });
  assert.ok(inCliff.nextRockId > 0);
  assert.equal(elsewhere.nextRockId, 0);
});

test("le vent ne souffle que sur l'arête, et alourdit la paroi sans pousser", () => {
  const state = createHazards();
  state.wind = { phase: 'gust', timer: 5, dir: -1 };
  const onRidge = playerIn('ridge');
  assert.deepEqual(windForce(state, level, onRidge), { windAccel: -950, windy: true });
  onRidge.mode = 'cling';
  assert.deepEqual(windForce(state, level, onRidge), { windAccel: 0, windy: true });
  assert.deepEqual(windForce(state, level, playerIn('cliff')), { windAccel: 0, windy: false });
});

test("une rafale est toujours annoncée avant de souffler", () => {
  const state = createHazards();
  const player = playerIn('ridge');
  const rng = createRng(9);
  let warned = false;
  simulate(20, events => {
    const before = state.wind.phase;
    stepHazards(state, level, player, rng, STEP_SECONDS, events);
    if (state.wind.phase === 'gust' && before !== 'gust') assert.equal(before, 'warning');
    warned ||= events.some(e => e.kind === 'gust-warning');
  });
  assert.ok(warned);
});

test("l'avalanche balaie son couloir et emporte le grimpeur qui s'y trouve", () => {
  const state = createHazards();
  const lane = level.avalancheLanes[0];
  const player = createPlayer(lane.x + 10, zone('couloir').bottom - 200);
  state.avalanche = { phase: 'warning', timer: STEP_SECONDS, lane: 0, front: 0, hit: false };
  const events = simulate(3, events => {
    stepHazards(state, level, player, createRng(1), STEP_SECONDS, events);
    return events.some(e => e.kind === 'avalanche-hit');
  });
  assert.ok(events.some(e => e.kind === 'avalanche-hit'));
  assert.ok(player.vy > 0);
});

test("hors du couloir de l'avalanche, on ne risque rien", () => {
  const state = createHazards();
  const [first, second] = level.avalancheLanes;
  const safeX = first.x + first.w + (second.x - first.x - first.w) / 2 - PLAYER_SIZE.w / 2;
  const player = createPlayer(safeX, zone('couloir').bottom - 200);
  state.avalanche = { phase: 'warning', timer: STEP_SECONDS, lane: 0, front: 0, hit: false };
  let swept = false;
  simulate(3, events => {
    stepHazards(state, level, player, createRng(1), STEP_SECONDS, events);
    swept ||= avalancheSlab(state, level) !== null;
  });
  assert.ok(swept);
  assert.equal(player.stun, 0);
});

test('rejouer les mêmes entrées redonne exactement la même ascension', () => {
  const inputs = createRng(5);
  const script = Array.from({ length: 6000 }, () => ({ ...NO_INPUT, left: inputs() < 0.3, right: inputs() < 0.5, up: inputs() < 0.6, jump: inputs() < 0.2 }));
  const play = () => {
    const world = createWorld(level);
    for (const input of script) stepWorld(world, input);
    return { player: world.player, hazards: world.hazards };
  };
  assert.deepEqual(play(), play());
});

test('poser le pied sur le sommet termine la course', () => {
  const world = createWorld(level);
  world.player.x = level.summit.x + 10;
  world.player.y = level.summit.y - PLAYER_SIZE.h - 1;
  stepWorld(world, NO_INPUT);
  assert.equal(world.reachedSummit, true);
});
