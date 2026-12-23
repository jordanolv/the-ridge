import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLAYER_SIZE } from '../game/constants';
import { CURRENT_COURSE } from '../game/courses';
import { encodeInputLog, InputRecorder, MAX_LOG_RUNS, MAX_RUN_STEPS } from '../game/input-log';
import { generateLevel, LEDGE_THICKNESS, levelForSeed, type Block, type Level } from '../game/level';
import { NO_INPUT, type PlayerInput } from '../game/player';
import { createRng } from '../game/rng';
import { stepsToMs } from '../game/run-time';
import { createWorld, stepWorld } from '../game/world';
import { CLOCK_TOLERANCE_MS, judgeRun } from './run-verdict';

const course = levelForSeed(CURRENT_COURSE.seed);
const HOUR = 60 * 60 * 1000;

function miniCourse(): Level {
  const base = generateLevel(1);
  const ground: Block = { kind: 'ground', x: 0, y: base.height - 40, w: base.width, h: 40 };
  const summit: Block = { kind: 'summit', x: 330, y: ground.y - 60, w: 120, h: LEDGE_THICKNESS };
  return { ...base, blocks: [ground, summit], summit, spawn: { x: 260, y: ground.y - PLAYER_SIZE.h } };
}

/** Joue la course comme le ferait l'Activity : une entrée enregistrée par pas, arrêt au sommet. */
function play(level: Level, script: (step: number) => Partial<PlayerInput>, maxSteps: number) {
  const world = createWorld(level);
  const recorder = new InputRecorder();
  while (!world.reachedSummit && world.steps < maxSteps) {
    const input = { ...NO_INPUT, ...script(world.steps) };
    recorder.record(input);
    stepWorld(world, input);
  }
  return { inputs: recorder.encode(), steps: world.steps, reachedSummit: world.reachedSummit };
}

const jumpRight = (step: number) => ({ right: true, jump: step < 40 });

test('le temps classé est celui de la course rejouée par le serveur', () => {
  const level = miniCourse();
  const live = play(level, jumpRight, 600);
  assert.ok(live.reachedSummit);
  assert.deepEqual(judgeRun(live.inputs, level, HOUR), { ok: true, timeMs: stepsToMs(live.steps), steps: live.steps });
});

test('triche : attendre puis annoncer un temps record ne classe rien, faute d’avoir grimpé', () => {
  const idle = encodeInputLog([{ mask: 0, steps: Math.round((18_060 * 120) / 1000) }]);
  assert.deepEqual(judgeRun(idle, course, 16_100), { ok: false, reason: 'summit-not-reached' });
});

test('triche : des entrées au hasard n’atteignent pas le sommet', () => {
  const rng = createRng(4);
  const random = play(course, () => ({ left: rng() < 0.3, right: rng() < 0.5, up: rng() < 0.5, jump: rng() < 0.3 }), 60 * 120);
  assert.equal(random.reachedSummit, false);
  assert.deepEqual(judgeRun(random.inputs, course, HOUR), { ok: false, reason: 'summit-not-reached' });
});

test('triche : une course valide jouée plus vite que le temps réel est refusée', () => {
  const level = miniCourse();
  const live = play(level, jumpRight, 600);
  const timeMs = stepsToMs(live.steps);
  assert.deepEqual(judgeRun(live.inputs, level, timeMs - CLOCK_TOLERANCE_MS - 1), { ok: false, reason: 'clock-mismatch' });
  assert.equal(judgeRun(live.inputs, level, timeMs - CLOCK_TOLERANCE_MS).ok, true);
});

test('triche : une course rejouée sur une autre montagne ne compte pas', () => {
  const live = play(miniCourse(), jumpRight, 600);
  assert.deepEqual(judgeRun(live.inputs, course, HOUR), { ok: false, reason: 'summit-not-reached' });
});

test('un journal qui continue après le sommet ne correspond pas à une course jouée', () => {
  const level = miniCourse();
  const live = play(level, jumpRight, 600);
  assert.deepEqual(judgeRun(`${live.inputs},01`, level, HOUR), { ok: false, reason: 'summit-not-reached' });
});

test('un journal plus long que l’attente réelle est refusé sans être rejoué', () => {
  const thirtyMinutes = encodeInputLog([{ mask: 2, steps: MAX_RUN_STEPS }]);
  const started = performance.now();
  assert.deepEqual(judgeRun(thirtyMinutes, course, 60_000), { ok: false, reason: 'clock-mismatch' });
  assert.ok(performance.now() - started < 50);
});

test('un journal d’entrées mal formé ou démesuré est refusé avant tout rejeu', () => {
  const tooLong = encodeInputLog([{ mask: 0, steps: MAX_RUN_STEPS + 1 }]);
  const tooManyRuns = Array.from({ length: MAX_LOG_RUNS + 1 }, (_, i) => `${i % 2}1`).join(',');
  for (const inputs of [undefined, null, 18060, '', 'zz', 'a', '0', '00', 'w1', '1-1', '01,,01', tooLong, tooManyRuns, { inputs: '01' }]) {
    assert.deepEqual(judgeRun(inputs, course, HOUR), { ok: false, reason: 'invalid-run' }, String(inputs).slice(0, 20));
  }
});
