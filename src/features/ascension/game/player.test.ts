import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PHYSICS, PLAYER_SIZE, STEP_SECONDS } from './constants';
import { LEDGE_THICKNESS, STEP_LIMITS, type Block } from './level';
import { createPlayer, NO_INPUT, stepPlayer, type Player, type PlayerInput, type Surroundings } from './player';

const GROUND: Block = { kind: 'ground', x: 0, y: 1000, w: 540, h: 40 };

const world = (...blocks: Block[]): Surroundings => ({ blocks: [GROUND, ...blocks], width: 540, windAccel: 0, windy: false });

function standingOn(block: Block, x: number): Player {
  return createPlayer(x, block.y - PLAYER_SIZE.h);
}

type Script = Partial<PlayerInput> | ((t: number, p: Player) => Partial<PlayerInput>);

function run(p: Player, s: Surroundings, seconds: number, input: Script, watch?: (p: Player) => void) {
  const steps = Math.round(seconds / STEP_SECONDS);
  for (let i = 0; i < steps; i++) {
    const t = i * STEP_SECONDS;
    stepPlayer(p, { ...NO_INPUT, ...(typeof input === 'function' ? input(t, p) : input) }, s, STEP_SECONDS);
    watch?.(p);
  }
}

const jumpRightThenStop = (t: number, p: Player) => ({ right: p.mode !== 'ground' || t === 0, jump: t < 0.5 });

test('au repos sur le sol, le grimpeur ne bouge pas', () => {
  const p = standingOn(GROUND, 100);
  run(p, world(), 1, {});
  assert.equal(p.y, GROUND.y - PLAYER_SIZE.h);
  assert.equal(p.mode, 'ground');
});

test("un saut monte d'environ 112 px", () => {
  const p = standingOn(GROUND, 100);
  let peak = p.y;
  const steps = Math.round(1 / STEP_SECONDS);
  for (let i = 0; i < steps; i++) {
    stepPlayer(p, { ...NO_INPUT, jump: true }, world(), STEP_SECONDS);
    peak = Math.min(peak, p.y);
  }
  const height = GROUND.y - PLAYER_SIZE.h - peak;
  assert.ok(Math.abs(height - PHYSICS.jumpVelocity ** 2 / (2 * PHYSICS.gravity)) < 4, `hauteur ${height}`);
});

test('relâcher le saut tôt donne un saut plus court', () => {
  const full = standingOn(GROUND, 100);
  const short = standingOn(GROUND, 100);
  let fullPeak = full.y;
  let shortPeak = short.y;
  for (let i = 0; i < 120; i++) {
    stepPlayer(full, { ...NO_INPUT, jump: true }, world(), STEP_SECONDS);
    stepPlayer(short, { ...NO_INPUT, jump: i < 5 }, world(), STEP_SECONDS);
    fullPeak = Math.min(fullPeak, full.y);
    shortPeak = Math.min(shortPeak, short.y);
  }
  assert.ok(shortPeak > fullPeak + 30);
});

test("le pire écart généré se franchit d'un saut sans élan", () => {
  const from: Block = { kind: 'ledge', x: 100, y: 900, w: 80, h: LEDGE_THICKNESS };
  const to: Block = { kind: 'ledge', x: from.x + from.w + STEP_LIMITS.maxGap, y: from.y - STEP_LIMITS.maxRise, w: 80, h: LEDGE_THICKNESS };
  const p = standingOn(from, from.x + from.w - PLAYER_SIZE.w);
  run(p, world(from, to), 1.2, jumpRightThenStop);
  assert.equal(p.mode, 'ground');
  assert.equal(p.support, to);
});

test('la tête passe sous le rebord suivant quand il surplombe le saut', () => {
  const from: Block = { kind: 'ledge', x: 100, y: 900, w: 80, h: LEDGE_THICKNESS };
  const to: Block = { kind: 'ledge', x: 210, y: from.y - STEP_LIMITS.maxRise, w: 80, h: LEDGE_THICKNESS };
  const above: Block = { kind: 'ledge', x: 120, y: to.y - STEP_LIMITS.minRise, w: 120, h: LEDGE_THICKNESS };
  const p = standingOn(from, from.x + from.w - PLAYER_SIZE.w);
  run(p, world(from, to, above), 1.2, jumpRightThenStop);
  assert.equal(p.support, to);
});

test('pousser vers une paroi en montant fait accrocher puis grimper', () => {
  const wall: Block = { kind: 'pillar', x: 200, y: 700, w: 50, h: 300 };
  const p = standingOn(GROUND, wall.x - PLAYER_SIZE.w);
  run(p, world(wall), 0.2, { right: true, up: true });
  assert.equal(p.mode, 'cling');
  assert.ok(p.y < GROUND.y - PLAYER_SIZE.h - 10);
  assert.ok(p.stamina.value < 100);
});

test('marcher contre une paroi sans monter ne fait pas accrocher', () => {
  const wall: Block = { kind: 'pillar', x: 200, y: 700, w: 50, h: 300 };
  const p = standingOn(GROUND, wall.x - PLAYER_SIZE.w - 5);
  run(p, world(wall), 0.5, { right: true });
  assert.equal(p.mode, 'ground');
  assert.equal(p.stamina.value, 100);
});

test('en haut de la paroi, le grimpeur se hisse dessus', () => {
  const wall: Block = { kind: 'pillar', x: 200, y: 750, w: 50, h: 250 };
  const p = standingOn(GROUND, wall.x - PLAYER_SIZE.w);
  run(p, world(wall), 4, (_t, p) => ({ right: p.mode !== 'ground' || p.support === GROUND, up: true }));
  assert.equal(p.mode, 'ground');
  assert.equal(p.support, wall);
});

test("sans endurance, le grimpeur lâche avant le haut d'une paroi trop haute", () => {
  const wall: Block = { kind: 'pillar', x: 200, y: 0, w: 50, h: 1000 };
  const p = standingOn(GROUND, wall.x - PLAYER_SIZE.w);
  let highest = p.y;
  let slipped = false;
  run(p, world(wall), 8, () => (slipped ? {} : { right: true, up: true }), p => {
    highest = Math.min(highest, p.y);
    if (p.stamina.exhausted) slipped = true;
  });
  assert.ok(slipped);
  assert.ok(highest > wall.y + 300, 'il ne grimpe pas toute la paroi');
  assert.equal(p.mode, 'ground');
  assert.equal(p.stamina.exhausted, false, 'la jauge remonte une fois au sol');
});

test("un saut depuis la paroi repousse à l'opposé et coûte de l'endurance", () => {
  const wall: Block = { kind: 'pillar', x: 200, y: 600, w: 50, h: 400 };
  const p = standingOn(GROUND, wall.x - PLAYER_SIZE.w);
  run(p, world(wall), 0.5, { right: true, up: true });
  const before = p.stamina.value;
  run(p, world(wall), 1 / 60, { jump: true });
  assert.equal(p.mode, 'air');
  assert.ok(p.vx < 0);
  assert.ok(p.vy < 0);
  assert.ok(p.stamina.value < before - 10);
});

test("pousser à l'opposé de la paroi fait lâcher", () => {
  const wall: Block = { kind: 'pillar', x: 200, y: 600, w: 50, h: 400 };
  const p = standingOn(GROUND, wall.x - PLAYER_SIZE.w);
  run(p, world(wall), 0.5, { right: true, up: true });
  run(p, world(wall), 1 / 60, { left: true });
  assert.notEqual(p.mode, 'cling');
});

test('une rafale dévie le grimpeur en plein saut', () => {
  const p = standingOn(GROUND, 270);
  const windy: Surroundings = { ...world(), windAccel: 950, windy: true };
  run(p, windy, 0.5, { jump: true });
  assert.ok(p.x > 300);
});
