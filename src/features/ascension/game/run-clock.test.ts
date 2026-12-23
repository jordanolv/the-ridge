import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RunClock, formatRunTime } from './run-clock';

function fakeClock() {
  let now = 1_000;
  const clock = new RunClock(() => now);
  return { clock, advance: (ms: number) => (now += ms) };
}

test('le chrono compte le temps écoulé depuis le départ', () => {
  const { clock, advance } = fakeClock();
  assert.equal(clock.elapsed(), 0);
  clock.start();
  advance(1_500);
  assert.equal(clock.elapsed(), 1_500);
});

test('une pause gèle le chrono', () => {
  const { clock, advance } = fakeClock();
  clock.start();
  advance(1_000);
  clock.pause();
  advance(5_000);
  assert.equal(clock.elapsed(), 1_000);
  clock.resume();
  advance(250);
  assert.equal(clock.elapsed(), 1_250);
});

test('mettre deux fois en pause ne compte la pause qu’une fois', () => {
  const { clock, advance } = fakeClock();
  clock.start();
  advance(1_000);
  clock.pause();
  advance(500);
  clock.pause();
  advance(500);
  clock.resume();
  advance(100);
  assert.equal(clock.elapsed(), 1_100);
});

test("l'arrivée fige le temps, même en pause", () => {
  const { clock, advance } = fakeClock();
  clock.start();
  advance(2_000);
  clock.pause();
  advance(3_000);
  assert.equal(clock.stop(), 2_000);
  advance(10_000);
  assert.equal(clock.elapsed(), 2_000);
  assert.equal(clock.running, false);
});

test('repartir remet le chrono à zéro', () => {
  const { clock, advance } = fakeClock();
  clock.start();
  advance(2_000);
  clock.stop();
  clock.start();
  advance(300);
  assert.equal(clock.elapsed(), 300);
});

test('remettre à zéro efface la course précédente avant le départ', () => {
  const { clock, advance } = fakeClock();
  clock.start();
  advance(2_000);
  clock.stop();
  clock.reset();
  advance(500);
  assert.equal(clock.elapsed(), 0);
  assert.equal(clock.running, false);
});

test('le temps s’affiche en minutes, secondes et centièmes', () => {
  assert.equal(formatRunTime(0), '0:00.00');
  assert.equal(formatRunTime(83_456), '1:23.45');
  assert.equal(formatRunTime(600_000), '10:00.00');
});
