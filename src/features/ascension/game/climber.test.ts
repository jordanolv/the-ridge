import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NO_INPUT, type PlayerInput } from './climber';
import { BODY, HOLD_DRAIN, STAMINA, STEPS_PER_SECOND } from './constants';
import { handmadeLevel } from './test-levels';
import { createWorld, stepWorld, type World } from './world';

const run = (world: World, input: Partial<PlayerInput>, steps: number) => {
  const events: string[] = [];
  for (let i = 0; i < steps; i++) {
    stepWorld(world, { ...NO_INPUT, ...input });
    events.push(...world.events);
    world.events.length = 0;
  }
  return events;
};

const ladder = (kind: 'jug' | 'crimp' = 'crimp') =>
  handmadeLevel([
    { x: 210, y: 100, kind },
    { x: 220, y: 150, kind },
    { x: 205, y: 200, kind },
  ]);

test('debout, ↑ attrape la prise au-dessus puis on grimpe de prise en prise', () => {
  const world = createWorld(ladder());
  const events = run(world, { up: true }, STEPS_PER_SECOND * 2);
  assert.ok(events.filter(event => event === 'grab').length >= 3);
  assert.equal(world.climber.mode, 'hang');
  assert.equal(world.climber.y, 200);
});

test('une prise plus loin que le bras ne s’attrape pas en tendant la main', () => {
  const world = createWorld(handmadeLevel([{ x: 210, y: 100, kind: 'jug' }, { x: 210, y: 210, kind: 'jug' }]));
  run(world, { up: true }, STEPS_PER_SECOND * 2);
  assert.equal(world.climber.y, 100);
});

test('un jeté (saut + ↑) franchit l’écart et se rattrape à la prise suivante', () => {
  const world = createWorld(handmadeLevel([{ x: 210, y: 100, kind: 'jug' }, { x: 214, y: 200, kind: 'jug' }]));
  run(world, { up: true }, STEPS_PER_SECOND);
  const before = world.climber.stamina;
  const events = run(world, { up: true, jump: true }, 1);
  assert.ok(events.includes('dyno'));
  assert.equal(world.climber.stamina, before - STAMINA.dynoCost);
  run(world, {}, STEPS_PER_SECOND);
  assert.equal(world.climber.mode, 'hang');
  assert.equal(world.climber.y, 200);
});

test('suspendu à une réglette on s’épuise, à une grosse prise on récupère', () => {
  const crimp = createWorld(ladder('crimp'));
  run(crimp, { up: true }, 40);
  run(crimp, {}, 10);
  const crimpStart = crimp.climber.stamina;
  run(crimp, {}, STEPS_PER_SECOND);
  assert.ok(Math.abs(crimpStart - crimp.climber.stamina - HOLD_DRAIN.crimp) < 0.01);

  const jug = createWorld(ladder('jug'));
  run(jug, { up: true }, 40);
  jug.climber.stamina = 50;
  run(jug, {}, STEPS_PER_SECOND);
  assert.ok(jug.climber.stamina > 50);
});

test('à bout de souffle on lâche, la corde retient et on repart du dernier relais', () => {
  const level = handmadeLevel(
    [
      { x: 210, y: 100, kind: 'crimp' },
      ...Array.from({ length: 8 }, (_, i) => ({ x: 210 + (i % 2) * 10, y: 190 + i * 50, kind: 'crimp' as const })),
    ],
    [{ x1: 150, x2: 270, y: 150, relay: 1, summit: false }],
  );
  const world = createWorld(level);
  const events = run(world, { up: true }, STEPS_PER_SECOND * 3);
  assert.ok(events.includes('relay'), 'la vire du relais devient le point de reprise');
  assert.equal(world.climber.checkpoint, 1);
  world.climber.stamina = 1;
  const fall = run(world, {}, STEPS_PER_SECOND * 3);
  assert.ok(fall.includes('exhausted'));
  assert.ok(fall.includes('whipper'));
  assert.ok(fall.includes('respawn'));
  assert.equal(world.climber.mode, 'stand');
  assert.equal(world.climber.ledge, 1);
  assert.ok(world.climber.stamina >= STAMINA.respawnFloor);
  assert.equal(world.climber.falls, 1);
});

test('une chute courte se pose sur la vire en dessous, sans retour au relais', () => {
  const level = handmadeLevel([{ x: 200, y: 150, kind: 'jug' }], [{ x1: 120, x2: 280, y: 60, relay: -1, summit: false }]);
  const world = createWorld(level);
  world.climber.y = 104;
  world.climber.ledge = 1;
  run(world, { up: true }, STEPS_PER_SECOND);
  assert.equal(world.climber.mode, 'hang');
  const events = [...run(world, { down: true, jump: true }, 1), ...run(world, { down: true }, STEPS_PER_SECOND)];
  assert.ok(events.includes('drop'));
  assert.ok(events.includes('land'));
  assert.ok(!events.includes('whipper'));
  assert.equal(world.climber.ledge, 1);
});

test('atteindre la vire du sommet termine la course', () => {
  const level = handmadeLevel([{ x: 210, y: 100, kind: 'jug' }], [{ x1: 150, x2: 270, y: 150, relay: -1, summit: true }]);
  const world = createWorld(level);
  const events = run(world, { up: true }, STEPS_PER_SECOND * 2);
  assert.ok(events.includes('summit'));
  assert.equal(world.reachedSummit, true);
});

test('debout, on marche le long de la vire sans la quitter', () => {
  const world = createWorld(handmadeLevel([]));
  run(world, { left: true }, STEPS_PER_SECOND * 10);
  assert.equal(world.climber.mode, 'stand');
  assert.equal(world.climber.x, 4);
  assert.ok(BODY.walkSpeed > 0);
});
