import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NO_INPUT } from './climber';
import { COMBO, SLIP, STEPS_PER_SECOND } from './constants';
import type { HoldKey } from './keys';
import { comboWindowSteps, slipPenaltySteps } from './pace';
import { reachTargets } from './reach';
import { handmadeLevel } from './test-levels';
import { windAt } from './wind';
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

test('mauvaise touche : on glisse sans lâcher, le chrono prend la pénalité, la main ne répond plus un instant', () => {
  const world = createWorld(ladder());
  climb(world, 'KeyW');
  const events = tap(world, 'KeyS');
  assert.ok(events.includes('slip'));
  assert.equal(world.climber.mode, 'hang');
  assert.equal(world.climber.hold, 0);
  assert.equal(world.climber.slips, 1);
  assert.equal(world.climber.penaltySteps, slipPenaltySteps(world.level, world.climber.y, false));
  assert.equal(rankedSteps(world), world.steps + world.climber.penaltySteps);

  assert.equal(climb(world, 'KeyD').length, 0, 'pendant la glissade la bonne touche est ignorée');
  assert.equal(world.climber.hold, 0);
  wait(world, SLIP.steps);
  climb(world, 'KeyD');
  assert.equal(world.climber.hold, 1);
});

test('les glissades s’additionnent au chrono et ne font jamais lâcher la prise', () => {
  const world = createWorld(ladder());
  climb(world, 'KeyW');
  for (let i = 0; i < 20; i++) {
    tap(world, 'KeyS');
    wait(world, SLIP.steps);
  }
  assert.equal(world.climber.mode, 'hang');
  assert.equal(world.climber.hold, 0);
  assert.equal(world.climber.slips, 20);
  assert.equal(world.climber.penaltySteps, 20 * slipPenaltySteps(world.level, world.climber.y, false));
});

test('une glissade pendant une rafale coûte la pénalité de rafale en plus, au pas où elle est jouée', () => {
  const level = { ...ladder(), windFrom: 0 };
  const gustStep = Array.from({ length: 40 * STEPS_PER_SECOND }, (_, step) => step).find(step => step > STEPS_PER_SECOND && windAt(level, step).gust !== 0)!;
  const calmStep = Array.from({ length: 40 * STEPS_PER_SECOND }, (_, step) => step).find(step => step > STEPS_PER_SECOND && windAt(level, step).gust === 0 && windAt(level, step + SLIP.steps + 1).gust !== 0)!;
  assert.ok(gustStep !== undefined && calmStep !== undefined);

  const penaltyAt = (step: number) => {
    const world = createWorld(level);
    climb(world, 'KeyW');
    wait(world, step - world.steps);
    assert.ok(tap(world, 'KeyS').includes('slip'));
    return world.climber.penaltySteps;
  };
  const calm = slipPenaltySteps(level, 100, false);
  assert.equal(penaltyAt(calmStep), calm, 'au calme, juste avant la rafale, pas de surcoût');
  assert.equal(penaltyAt(gustStep), calm + SLIP.gustPenaltySteps);
});

test('sur une vire aussi, une mauvaise touche coûte la pénalité sans faire tomber', () => {
  const world = createWorld(ladder());
  assert.ok(tap(world, 'KeyS').includes('slip'));
  assert.equal(world.climber.mode, 'stand');
  assert.equal(world.climber.penaltySteps, slipPenaltySteps(world.level, world.climber.y, false));
});

test('enchaîner vite fait monter le combo et retire du temps au chrono ; trop attendre le remet à un', () => {
  const holds = Array.from({ length: 14 }, (_, i) => ({ x: 210 + (i % 2) * 12, y: 80 + i * 45, kind: 'jug' as const, key: (['KeyW', 'KeyD'] as const)[i % 2] }));
  const world = createWorld(handmadeLevel(holds));
  for (let i = 0; i < 12; i++) climb(world, holds[i].key);
  assert.equal(world.climber.combo, 12);
  assert.equal(world.climber.bestCombo, 12);
  assert.ok(world.climber.bonusSteps > 0);
  assert.equal(world.climber.penaltySteps, 0);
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

test('une prise de jeté se prend avec Espace, au-delà de la portée du bras', () => {
  const level = handmadeLevel([
    { x: 210, y: 100, kind: 'jug', key: 'KeyW' },
    { x: 214, y: 210, kind: 'jug', jete: true },
  ]);
  assert.equal(level.holds[1].key, 'Space');
  const world = createWorld(level);
  climb(world, 'KeyW');
  assert.ok(tap(world, 'KeyD').includes('slip'), 'une lettre ne remplace pas le jeté');
  wait(world, SLIP.steps);
  assert.ok(tap(world, 'Space').includes('dyno'));
  settle(world);
  assert.equal(world.climber.y, 210);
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

test('plus on monte, plus la fenêtre du combo se resserre et plus une glissade coûte ; une rafale l’alourdit', () => {
  const level = handmadeLevel([], [{ x1: 0, x2: 420, y: 1000, relay: -1, summit: true }]);
  assert.ok(comboWindowSteps(level, 900) < comboWindowSteps(level, 0));
  assert.equal(comboWindowSteps(level, 0), COMBO.windowSteps);
  assert.equal(comboWindowSteps(level, 1000), COMBO.windowStepsAtTop);
  assert.equal(slipPenaltySteps(level, 0, false), SLIP.penaltySteps);
  assert.equal(slipPenaltySteps(level, 1000, false), SLIP.penaltySteps + SLIP.penaltyStepsAtTop);
  assert.ok(slipPenaltySteps(level, 900, false) > slipPenaltySteps(level, 0, false));
  assert.equal(slipPenaltySteps(level, 0, true), SLIP.penaltySteps + SLIP.gustPenaltySteps);
});

test('la vire d’un relais devient le point d’ancrage de la corde', () => {
  const level = handmadeLevel([{ x: 210, y: 100, kind: 'crimp', key: 'KeyW' }], [{ x1: 150, x2: 270, y: 150, relay: 1, summit: false, key: 'KeyS' }]);
  const world = createWorld(level);
  climb(world, 'KeyW');
  assert.ok(climb(world, 'KeyS').includes('relay'));
  assert.equal(world.climber.checkpoint, 1);
});

test('atteindre la vire du sommet termine la course', () => {
  const level = handmadeLevel([{ x: 210, y: 100, kind: 'jug', key: 'KeyW' }], [{ x1: 150, x2: 270, y: 150, relay: -1, summit: true, key: 'KeyD' }]);
  const world = createWorld(level);
  climb(world, 'KeyW');
  const events = climb(world, 'KeyD');
  assert.ok(events.includes('summit'));
  assert.equal(world.reachedSummit, true);
});
