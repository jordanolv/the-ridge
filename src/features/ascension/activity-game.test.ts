import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GameAudio } from '../../../activity/src/game/ascension/audio';
import { IDLE_STICK, STICK_THRESHOLDS, stickDirection, type StickDirection } from '../../../activity/src/game/ascension/stick';
import { isTransientFailure, withRetries } from '../../../activity/src/game/ascension/run/retry';
import { HttpError } from '../../../activity/src/lib/http';
import { createLeaveGuard } from '../../../activity/src/lib/leave-guard';
import { encodeInputLog, maskOf } from './game/input-log';
import { NO_INPUT } from './game/climber';

function logOfThumb(path: [number, number][]): string {
  let direction: StickDirection = IDLE_STICK;
  const runs: { mask: number; steps: number }[] = [];
  for (const [dx, dy] of path) {
    direction = stickDirection(direction, dx, dy);
    const mask = maskOf({ ...NO_INPUT, ...direction });
    const last = runs.at(-1);
    if (last?.mask === mask) last.steps++;
    else runs.push({ mask, steps: 1 });
  }
  return encodeInputLog(runs);
}

test('le stick enclenche une direction au seuil d’entrée et la garde jusqu’au seuil de sortie', () => {
  const { press, hold } = STICK_THRESHOLDS.horizontal;
  assert.equal(stickDirection(IDLE_STICK, press - 1, 0).right, false);
  const right = stickDirection(IDLE_STICK, press + 1, 0);
  assert.equal(right.right, true);
  assert.equal(stickDirection(right, hold + 1, 0).right, true);
  assert.equal(stickDirection(right, hold - 1, 0).right, false);
});

test('un pouce qui tremble sur une diagonale ne fait pas clignoter la direction', () => {
  const { press } = STICK_THRESHOLDS.vertical;
  const jitter = Array.from({ length: 2_000 }, (_, i): [number, number] => [press + (i % 2 ? 3 : -3), -(press + (i % 3) - 1)]);
  const runs = logOfThumb(jitter).split(',');
  assert.ok(runs.length <= 2, `${runs.length} plages pour un pouce immobile`);
});

test('le stick relâché revient au repos', () => {
  const held = stickDirection(IDLE_STICK, -40, 40);
  assert.deepEqual(stickDirection(held, 0, 0), IDLE_STICK);
});

test('un envoi coupé par le réseau est réessayé puis réussit', async () => {
  let attempts = 0;
  const waits: number[] = [];
  const result = await withRetries(
    async () => {
      if (++attempts < 3) throw new TypeError('Failed to fetch');
      return 'classé';
    },
    [10, 20],
    async ms => void waits.push(ms),
  );
  assert.equal(result, 'classé');
  assert.deepEqual(waits, [10, 20]);
});

test('un envoi refusé par le serveur n’est pas réessayé', async () => {
  let attempts = 0;
  await assert.rejects(
    withRetries(
      async () => {
        attempts++;
        throw new HttpError(413, '/api/activity/ascension/finish');
      },
      [10, 20],
      async () => undefined,
    ),
  );
  assert.equal(attempts, 1);
});

test('après les renvois automatiques, l’échec remonte pour proposer « Renvoyer »', async () => {
  let attempts = 0;
  await assert.rejects(
    withRetries(
      async () => {
        attempts++;
        throw new HttpError(502, '/api/activity/ascension/finish');
      },
      [10, 20],
      async () => undefined,
    ),
  );
  assert.equal(attempts, 3);
  assert.equal(isTransientFailure(new HttpError(503, '/x')), true);
  assert.equal(isTransientFailure(new HttpError(403, '/x')), false);
});

test('sans garde, un lancement depuis Discord change de page tout de suite', () => {
  const guard = createLeaveGuard();
  let left = false;
  guard.leave(() => (left = true));
  assert.equal(left, true);
});

test('pendant une course, le garde retient la sortie jusqu’à la confirmation', () => {
  const guard = createLeaveGuard();
  let pending: (() => void) | null = null;
  const release = guard.set(leave => (pending = leave));
  let left = false;
  guard.leave(() => (left = true));
  assert.equal(left, false);
  pending!();
  assert.equal(left, true);

  release();
  left = false;
  guard.leave(() => (left = true));
  assert.equal(left, true);
});

test('retirer un ancien garde ne retire pas celui qui l’a remplacé', () => {
  const guard = createLeaveGuard();
  const releaseOld = guard.set(() => undefined);
  guard.set(() => undefined);
  releaseOld();
  let left = false;
  guard.leave(() => (left = true));
  assert.equal(left, false);
});

test('quitter le jeu ferme le contexte audio, le geste suivant en rouvre un neuf', () => {
  const contexts: { closed: boolean }[] = [];
  const node = () => ({ connect: (next: unknown) => next ?? node(), gain: { value: 0, setTargetAtTime: () => undefined }, frequency: { value: 0 }, type: '', buffer: null, loop: false, start: () => undefined });
  class FakeAudioContext {
    closed = false;
    sampleRate = 8_000;
    currentTime = 0;
    destination = {};
    constructor() {
      contexts.push(this);
    }
    createGain = node;
    createBiquadFilter = node;
    createBufferSource = node;
    createBuffer = (_channels: number, length: number) => ({ getChannelData: () => new Float32Array(length) });
    resume = async () => undefined;
    close = async () => {
      this.closed = true;
    };
  }
  const previous = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = { AudioContext: FakeAudioContext };
  try {
    const audio = new GameAudio();
    audio.unlock();
    audio.close();
    assert.equal(contexts.length, 1);
    assert.equal(contexts[0].closed, true);
    audio.setWind(1);
    audio.unlock();
    assert.equal(contexts.length, 2);
    assert.equal(contexts[1].closed, false);
  } finally {
    (globalThis as { window?: unknown }).window = previous;
  }
});
