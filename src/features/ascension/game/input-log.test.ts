import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeInputLog, encodeInputLog, InputRecorder, inputOf, maskOf } from './input-log';
import { NO_INPUT } from './climber';
import { HOLD_KEYS } from './keys';

test('chaque touche tient dans un masque et en revient identique', () => {
  for (const key of HOLD_KEYS) assert.equal(inputOf(maskOf({ press: key })).press, key);
  assert.equal(maskOf(NO_INPUT), 0);
  assert.equal(inputOf(0).press, null);
});

test('les pas sans frappe sont regroupés en une plage, chaque frappe tient un pas', () => {
  const recorder = new InputRecorder();
  for (let i = 0; i < 300; i++) recorder.record(NO_INPUT);
  recorder.record({ press: 'KeyD' });
  recorder.record({ press: 'Space' });
  recorder.record(NO_INPUT);
  assert.equal(recorder.encode(), `0${(300).toString(36)},41,51,01`);
  assert.deepEqual(decodeInputLog(recorder.encode()), [
    { mask: 0, steps: 300 },
    { mask: 4, steps: 1 },
    { mask: 5, steps: 1 },
    { mask: 0, steps: 1 },
  ]);
});

test('encoder puis décoder redonne le même journal', () => {
  const runs = [
    { mask: 1, steps: 1 },
    { mask: 0, steps: 50_000 },
    { mask: 3, steps: 1 },
  ];
  assert.deepEqual(decodeInputLog(encodeInputLog(runs)), runs);
});

test('une touche tenue plusieurs pas ou une touche inconnue rendent le journal illisible', () => {
  assert.equal(decodeInputLog(encodeInputLog([{ mask: 2, steps: 40 }])), null);
  assert.equal(decodeInputLog(encodeInputLog([{ mask: HOLD_KEYS.length + 1, steps: 1 }])), null);
});

test('vider le journal repart de zéro', () => {
  const recorder = new InputRecorder();
  recorder.record(NO_INPUT);
  recorder.clear();
  recorder.record({ press: 'KeyW' });
  assert.equal(recorder.encode(), '11');
});
