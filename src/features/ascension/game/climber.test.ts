import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NO_INPUT } from './climber';
import { COMBO, HOLD_DRAIN, SLIP, STAMINA, STEPS_PER_SECOND } from './constants';
import type { HoldKey } from './keys';
import { comboWindowSteps, drainFactor, slipCost } from './pace';
import { reachTargets } from './reach';
import { handmadeLevel } from './test-levels';
import { createWorld, rankedSteps, stepWorld, type World } from './world';

const wait = (world: World, steps: number) => {
  const events: string[] = [];
  for (let i = 0; i < steps; i++) {
    stepWorld(world, NO_INPUT);
    events.push(...world.events);
    world.events.length = 0;
  }
  return events;
};

const tap = (world: World, key: HoldKey) => {
  stepWorld(world, { press: key });
  const events = [...world.events];
  world.events.length = 0;
  return events;
};

const settle = (world: World) => {
  const events: string[] = [];
  let guard = 0;
  while (world.climber.mode === 'move' && guard++ < 2_000) events.push(...wait(world, 1));
  return events;
};

const climb = (world: World, key: HoldKey) => [...tap(world, key), ...settle(world)];

const ladder = (kind: 'jug' | 'crimp' = 'crimp') =>
  handmadeLevel([
    { x: 210, y: 100, kind, key: 'KeyW' },
    { x: 220, y: 150, kind, key: 'KeyD' },
    { x: 205, y: 200, kind, key: 'KeyA' },
  ]);

test('la bonne touche attrape la prise qui l’affiche, de prise en prise', () => {
  const world = createWorld(ladder());
  assert.ok(climb(world, 'KeyW').includes('grab'));
  assert.equal(world.climber.y, 100);
  climb(world, 'KeyD');
  climb(world, 'KeyA');
  assert.equal(world.climber.mode, 'hang');
  assert.equal(world.climber.y, 200);
});

test('maintenir une touche ne compte qu’une frappe : rien ne bouge sans nouvelle frappe', () => {
  const world = createWorld(ladder());
  climb(world, 'KeyW');
  wait(world, STEPS_PER_SECOND);
  assert.equal(world.climber.hold, 0);
});

test('chaque touche n’allume qu’une prise à la fois, la plus haute', () => {
  const level = handmadeLevel([
    { x: 210, y: 100, kind: 'jug', key: 'KeyW' },
    { x: 180, y: 140, kind: 'jug', key: 'KeyS' },
    { x: 240, y: 160, kind: 'jug', key: 'KeyS' },
  ]);
  const world = createWorld(level);
  climb(world, 'KeyW');
  const lit = reachTargets(level, world.climber).filter(target => target.key === 'KeyS');
  assert.equal(lit.length, 1);
  assert.equal(lit[0].y, 160);
});

test('mauvaise touche : on glisse, le souffle baisse, la main ne répond plus un instant, sans chute', () => {
  const world = createWorld(ladder());
  climb(world, 'KeyW');
  world.climber.stamina = 60;
  const events = tap(world, 'KeyS');
  assert.ok(events.includes('slip'));
  assert.equal(world.climber.mode, 'hang');
  assert.ok(Math.abs(60 - world.climber.stamina - slipCost(world.level, world.climber.y)) < 0.2);
  assert.equal(world.climber.slips, 1);

  assert.equal(climb(world, 'KeyD').length, 0, 'pendant la glissade la bonne touche est ignorée');
  assert.equal(world.climber.hold, 0);
  wait(world, SLIP.steps);
  climb(world, 'KeyD');
  assert.equal(world.climber.hold, 1);
});

test('une mauvaise touche de trop à bout de souffle fait lâcher, la corde retient', () => {
  const world = createWorld(ladder());
  climb(world, 'KeyW');
  world.climber.stamina = 2;
  tap(world, 'KeyS');
  const fall = wait(world, STEPS_PER_SECOND * 3);
  assert.ok(fall.includes('exhausted'));
  assert.equal(world.climber.mode, 'stand');
});

test('enchaîner vite fait monter le combo et retire du temps au chrono ; trop attendre le remet à un', () => {
  const holds = Array.from({ length: 14 }, (_, i) => ({ x: 210 + (i % 2) * 12, y: 80 + i * 45, kind: 'jug' as const, key: (['KeyW', 'KeyD'] as const)[i % 2] }));
  const world = createWorld(handmadeLevel(holds));
  for (let i = 0; i < 12; i++) climb(world, holds[i].key);
  assert.equal(world.climber.combo, 12);
  assert.equal(world.climber.bestCombo, 12);
  assert.ok(world.climber.bonusSteps > 0);
  assert.equal(rankedSteps(world), world.steps - world.climber.bonusSteps);

  wait(world, comboWindowSteps(world.level, world.climber.y) + 1);
  climb(world, holds[12].key);
  assert.equal(world.climber.combo, 1);
  assert.equal(world.climber.bestCombo, 12);
});

test('une mauvaise touche casse le combo', () => {
  const world = createWorld(ladder());
  climb(world, 'KeyW');
  climb(world, 'KeyD');
  assert.equal(world.climber.combo, 2);
  tap(world, 'KeyS');
  assert.equal(world.climber.combo, 0);
});

test('une touche frappée juste avant l’arrivée est jouée à l’arrivée, trop tôt elle est perdue', () => {
  const early = createWorld(ladder());
  tap(early, 'KeyW');
  tap(early, 'KeyD');
  settle(early);
  assert.equal(early.climber.hold, 0);
  assert.equal(early.climber.slips, 0, 'une frappe pendant un mouvement n’est pas une erreur');

  const late = createWorld(ladder());
  tap(late, 'KeyW');
  const move = late.climber.move!;
  wait(late, move.steps - COMBO.bufferSteps);
  tap(late, 'KeyD');
  assert.equal(late.climber.queued, 'KeyD');
  settle(late);
  assert.equal(late.climber.hold, 1, 'la touche gardée part dès l’arrivée');
  assert.equal(late.climber.combo, 2);
});

test('une prise de jeté se prend avec Espace, au-delà de la portée du bras, et coûte du souffle', () => {
  const level = handmadeLevel([
    { x: 210, y: 100, kind: 'jug', key: 'KeyW' },
    { x: 214, y: 210, kind: 'jug', jete: true },
  ]);
  assert.equal(level.holds[1].key, 'Space');
  const world = createWorld(level);
  climb(world, 'KeyW');
  assert.ok(tap(world, 'KeyD').includes('slip'), 'une lettre ne remplace pas le jeté');
  wait(world, SLIP.steps);
  const before = world.climber.stamina;
  assert.ok(tap(world, 'Space').includes('dyno'));
  assert.ok(Math.abs(before - world.climber.stamina - STAMINA.dynoCost) < 0.2);
  settle(world);
  assert.equal(world.climber.y, 210);
});

test('sans le souffle pour un jeté, Espace ne fait rien et n’est pas compté comme une erreur', () => {
  const world = createWorld(handmadeLevel([{ x: 210, y: 100, kind: 'jug', key: 'KeyW' }, { x: 214, y: 210, kind: 'jug', jete: true }]));
  climb(world, 'KeyW');
  world.climber.stamina = STAMINA.dynoCost - 2;
  assert.deepEqual(tap(world, 'Space'), []);
  assert.equal(world.climber.mode, 'hang');
  assert.equal(world.climber.slips, 0);
});

test('depuis une vire, la prise allumée est atteinte en longeant la vire', () => {
  const level = handmadeLevel([{ x: 200, y: 100, kind: 'jug', key: 'KeyW' }, { x: 330, y: 230, kind: 'jug', key: 'KeyD' }], [{ x1: 120, x2: 380, y: 160, relay: -1, summit: false, key: 'KeyA' }]);
  const world = createWorld(level);
  climb(world, 'KeyW');
  climb(world, 'KeyA');
  assert.equal(world.climber.mode, 'stand');
  assert.ok(climb(world, 'KeyD').includes('grab'));
  assert.equal(world.climber.x, 330);
});

test('suspendu à une réglette on s’épuise, plus vite en altitude ; à une grosse prise on récupère', () => {
  const crimp = createWorld(ladder('crimp'));
  climb(crimp, 'KeyW');
  const start = crimp.climber.stamina;
  wait(crimp, STEPS_PER_SECOND);
  const expected = HOLD_DRAIN.crimp * drainFactor(crimp.level, crimp.climber.y);
  assert.ok(Math.abs(start - crimp.climber.stamina - expected) < 0.01);

  const jug = createWorld(ladder('jug'));
  climb(jug, 'KeyW');
  jug.climber.stamina = 50;
  wait(jug, STEPS_PER_SECOND);
  assert.ok(jug.climber.stamina > 50);
});

test('plus on monte, plus la fenêtre du combo se resserre et plus une glissade coûte', () => {
  const level = handmadeLevel([], [{ x1: 0, x2: 420, y: 1000, relay: -1, summit: true }]);
  assert.ok(comboWindowSteps(level, 900) < comboWindowSteps(level, 0));
  assert.equal(comboWindowSteps(level, 0), COMBO.windowSteps);
  assert.equal(comboWindowSteps(level, 1000), COMBO.windowStepsAtTop);
  assert.ok(slipCost(level, 900) > slipCost(level, 0));
  assert.ok(drainFactor(level, 900) > drainFactor(level, 0));
});

test('à bout de souffle on lâche, la corde retient et on repart du dernier relais', () => {
  const holds = [{ x: 210, y: 100, kind: 'crimp' as const, key: 'KeyW' as const }, ...Array.from({ length: 6 }, (_, i) => ({ x: 210 + (i % 2) * 10, y: 190 + i * 50, kind: 'crimp' as const, key: (['KeyD', 'KeyA'] as const)[i % 2] }))];
  const level = handmadeLevel(holds, [{ x1: 150, x2: 270, y: 150, relay: 1, summit: false, key: 'KeyS' }]);
  const world = createWorld(level);
  climb(world, 'KeyW');
  assert.ok(climb(world, 'KeyS').includes('relay'), 'la vire du relais devient le point de reprise');
  assert.equal(world.climber.checkpoint, 1);
  for (const hold of holds.slice(1, 6)) climb(world, hold.key);
  world.climber.stamina = 1;
  const fall = wait(world, STEPS_PER_SECOND * 3);
  assert.ok(fall.includes('exhausted'));
  assert.ok(fall.includes('whipper'));
  assert.ok(fall.includes('respawn'));
  assert.equal(world.climber.mode, 'stand');
  assert.equal(world.climber.ledge, 1);
  assert.ok(world.climber.stamina >= STAMINA.respawnFloor);
  assert.equal(world.climber.falls, 1);
  assert.equal(world.climber.combo, 0);
});

test('une chute courte se pose sur la vire en dessous, sans retour au relais', () => {
  const level = handmadeLevel([{ x: 200, y: 150, kind: 'crimp', key: 'KeyD' }], [{ x1: 120, x2: 280, y: 60, relay: -1, summit: false, key: 'KeyW' }]);
  const world = createWorld(level);
  world.climber.y = 104;
  world.climber.ledge = 1;
  climb(world, 'KeyD');
  assert.equal(world.climber.mode, 'hang');
  world.climber.stamina = 0.01;
  const events = wait(world, STEPS_PER_SECOND);
  assert.ok(events.includes('land'));
  assert.ok(!events.includes('whipper'));
  assert.equal(world.climber.ledge, 1);
});

test('atteindre la vire du sommet termine la course', () => {
  const level = handmadeLevel([{ x: 210, y: 100, kind: 'jug', key: 'KeyW' }], [{ x1: 150, x2: 270, y: 150, relay: -1, summit: true, key: 'KeyD' }]);
  const world = createWorld(level);
  climb(world, 'KeyW');
  const events = climb(world, 'KeyD');
  assert.ok(events.includes('summit'));
  assert.equal(world.reachedSummit, true);
});
