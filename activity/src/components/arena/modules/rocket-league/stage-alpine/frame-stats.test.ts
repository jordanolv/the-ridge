import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FrameWindow, percentile, summarizeFrames } from './frame-stats.ts';

test('le p95 est le rang le plus proche : une seule image lente sur vingt ne le fait pas bouger', () => {
  const deltas = [...Array.from({ length: 19 }, () => 16), 50];
  assert.equal(percentile(deltas, 0.95), 16);
  assert.equal(percentile([...deltas, 50], 0.95), 50);
  assert.equal(percentile([], 0.95), 0);
});

test('les FPS viennent de la durée totale, pas de la moyenne des inverses', () => {
  const summary = summarizeFrames([10, 30]);
  assert.equal(summary.frames, 2);
  assert.equal(summary.fps, 50);
  assert.equal(summary.averageMs, 20);
  assert.equal(summary.worstMs, 30);
});

test('la fenêtre glissante oublie les images les plus anciennes', () => {
  const window = new FrameWindow(3);
  for (const delta of [100, 10, 10, 10]) window.push(delta);
  assert.equal(window.summary().worstMs, 10);
  window.clear();
  assert.equal(window.summary().frames, 0);
});
