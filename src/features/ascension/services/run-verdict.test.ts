import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findAscent } from '../game/autopilot';
import { NO_INPUT, type PlayerInput } from '../game/climber';
import { SLIP } from '../game/constants';
import { COURSES } from '../game/courses';
import { encodeInputLog, InputRecorder, MAX_LOG_RUNS, MAX_RUN_STEPS, maskOf, type InputRun } from '../game/input-log';
import { HOLD_KEYS } from '../game/keys';
import { levelFor } from '../game/level';
import { slipPenaltySteps } from '../game/pace';
import { reachTargets } from '../game/reach';
import { replayRun } from '../game/replay';
import { createRng } from '../game/rng';
import { stepsToMs } from '../game/run-time';
import { createWorld, stepWorld } from '../game/world';
import { CLOCK_TOLERANCE_MS, judgeRun } from './run-verdict';

const level = levelFor(COURSES[0]);
const course = levelFor(COURSES[1]);
const HOUR = 60 * 60 * 1000;
const ascent: InputRun[] = findAscent(level)!;
const ascentSteps = ascent.reduce((sum, run) => sum + run.steps, 0);
const inputs = encodeInputLog(ascent);
const ascentBonus = replayRun(level, ascent).bonusSteps;

/** Joue la course comme le ferait l'Activity : une entrée enregistrée par pas. */
function play(script: (step: number) => Partial<PlayerInput>, maxSteps: number) {
  const world = createWorld(course);
  const recorder = new InputRecorder();
  while (!world.reachedSummit && world.steps < maxSteps) {
    const input = { ...NO_INPUT, ...script(world.steps) };
    recorder.record(input);
    stepWorld(world, input);
  }
  return { inputs: recorder.encode(), reachedSummit: world.reachedSummit };
}

test('le temps classé est celui de la course rejouée par le serveur, moins le bonus de ses combos', () => {
  assert.ok(ascentBonus > 0);
  assert.deepEqual(judgeRun(inputs, level, HOUR), { ok: true, timeMs: stepsToMs(ascentSteps - ascentBonus), steps: ascentSteps, bonusSteps: ascentBonus, penaltySteps: 0 });
});

test('le serveur recalcule la pénalité des glissades : une mauvaise touche ne peut pas être effacée du temps', () => {
  const start = createWorld(level);
  const lit = new Set(reachTargets(level, start.climber).map(target => target.key));
  const wrong = HOLD_KEYS.find(key => !lit.has(key))!;
  const slipped = [{ mask: maskOf({ press: wrong }), steps: 1 }, { mask: 0, steps: SLIP.steps }, ...ascent];
  const steps = slipped.reduce((sum, run) => sum + run.steps, 0);
  const verdict = judgeRun(encodeInputLog(slipped), level, HOUR);
  assert.ok(verdict.ok);
  const penalty = slipPenaltySteps(level, start.climber.y, false);
  assert.equal(verdict.penaltySteps, penalty);
  assert.equal(verdict.timeMs, stepsToMs(steps - verdict.bonusSteps + penalty));
});

test('triche : une touche tenue pour qu’elle se rejoue à chaque pas est refusée avant tout rejeu', () => {
  const held = encodeInputLog(ascent.map(run => (run.mask === 0 ? run : { ...run, steps: 3 })));
  assert.deepEqual(judgeRun(held, level, HOUR), { ok: false, reason: 'invalid-run' });
});

test('triche : attendre puis annoncer un temps record ne classe rien, faute d’avoir grimpé', () => {
  const idle = encodeInputLog([{ mask: 0, steps: 18 * 120 }]);
  assert.deepEqual(judgeRun(idle, level, 20_000), { ok: false, reason: 'summit-not-reached' });
});

test('triche : des entrées au hasard n’atteignent pas le sommet', () => {
  const rng = createRng(4);
  let previous: PlayerInput['press'] = null;
  const random = play(() => {
    const key = rng() < 0.08 ? HOLD_KEYS[Math.floor(rng() * HOLD_KEYS.length)] : null;
    previous = key === previous ? null : key;
    return { press: previous };
  }, 120 * 120);
  assert.equal(random.reachedSummit, false);
  assert.deepEqual(judgeRun(random.inputs, course, HOUR), { ok: false, reason: 'summit-not-reached' });
});

test('triche : une course valide jouée plus vite que le temps réel est refusée', () => {
  const timeMs = stepsToMs(ascentSteps);
  assert.deepEqual(judgeRun(inputs, level, timeMs - CLOCK_TOLERANCE_MS - 1), { ok: false, reason: 'clock-mismatch' });
  assert.equal(judgeRun(inputs, level, timeMs - CLOCK_TOLERANCE_MS).ok, true);
});

test('triche : une course rejouée sur une autre montagne ne compte pas', () => {
  assert.deepEqual(judgeRun(inputs, course, HOUR), { ok: false, reason: 'summit-not-reached' });
});

test('un journal qui continue après le sommet ne correspond pas à une course jouée', () => {
  assert.deepEqual(judgeRun(`${inputs},01`, level, HOUR), { ok: false, reason: 'summit-not-reached' });
});

test('un journal plus long que l’attente réelle est refusé sans être rejoué', () => {
  const thirtyMinutes = encodeInputLog([{ mask: 0, steps: MAX_RUN_STEPS }]);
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
