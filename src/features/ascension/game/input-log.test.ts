import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeInputLog, encodeInputLog, InputRecorder, inputOf, maskOf } from './input-log';
import { NO_INPUT } from './climber';

test('chaque combinaison de touches tient dans un masque et en revient identique', () => {
  for (let mask = 0; mask < 32; mask++) assert.equal(maskOf(inputOf(mask)), mask);
  assert.equal(maskOf(NO_INPUT), 0);
});

test('les pas identiques consécutifs sont regroupés en une plage', () => {
  const recorder = new InputRecorder();
  for (let i = 0; i < 300; i++) recorder.record({ ...NO_INPUT, right: true });
  recorder.record({ ...NO_INPUT, right: true, jump: true });
  recorder.record(NO_INPUT);
  assert.equal(recorder.encode(), `2${(300).toString(36)},i1,01`);
  assert.deepEqual(decodeInputLog(recorder.encode()), [
    { mask: 2, steps: 300 },
    { mask: 18, steps: 1 },
    { mask: 0, steps: 1 },
  ]);
});

test('encoder puis décoder redonne le même journal', () => {
  const runs = [
    { mask: 31, steps: 1 },
    { mask: 0, steps: 50_000 },
    { mask: 5, steps: 7 },
  ];
  assert.deepEqual(decodeInputLog(encodeInputLog(runs)), runs);
});

test('vider le journal repart de zéro', () => {
  const recorder = new InputRecorder();
  recorder.record(NO_INPUT);
  recorder.clear();
  recorder.record({ ...NO_INPUT, up: true });
  assert.equal(recorder.encode(), '41');
});
