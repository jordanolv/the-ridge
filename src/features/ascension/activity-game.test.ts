import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { SKINS, CHARACTERS, LEGACY_CHARACTERS, characterById, DEFAULT_CHARACTER_ID, type ClimberLook } from './characters';
import { drawClimberBack, drawClimberFront } from '../../../activity/src/game/ascension/render/climber-sprite';
import { drawAstronautBack } from '../../shared/ascension/astronaut-sprite';
import { GameAudio } from '../../../activity/src/game/ascension/audio';
import { PressQueue } from '../../../activity/src/game/ascension/controls';
import { KEY_LABELS, layoutFromKey, layoutFromLanguages } from '../../../activity/src/game/ascension/keyboard-layout';
import { isTransientFailure, withRetries } from '../../../activity/src/game/ascension/run/retry';
import { HttpError } from '../../../activity/src/lib/http';
import { createLeaveGuard } from '../../../activity/src/lib/leave-guard';
import { decodeInputLog, InputRecorder } from './game/input-log';

test('une frappe est rendue une seule fois, au pas suivant', () => {
  const queue = new PressQueue();
  queue.push('KeyD');
  assert.equal(queue.read().press, 'KeyD');
  assert.equal(queue.read().press, null);
});

test('deux frappes de la même touche ne tombent jamais sur deux pas de suite : le journal reste valide', () => {
  const queue = new PressQueue();
  const recorder = new InputRecorder();
  queue.push('KeyW');
  queue.push('KeyW');
  const presses = Array.from({ length: 4 }, () => queue.read());
  for (const input of presses) recorder.record(input);
  assert.deepEqual(presses.map(input => input.press), ['KeyW', null, 'KeyW', null]);
  assert.ok(decodeInputLog(recorder.encode()));
});

test('marteler les touches ne remplit pas la file au-delà de deux frappes', () => {
  const queue = new PressQueue();
  for (const key of ['KeyW', 'KeyA', 'KeyS', 'KeyD'] as const) queue.push(key);
  assert.deepEqual([queue.read().press, queue.read().press, queue.read().press], ['KeyW', 'KeyA', null]);
});

test('la disposition du clavier se lit sur une frappe de la touche physique W ou A', () => {
  assert.equal(layoutFromKey('KeyW', 'z'), 'azerty');
  assert.equal(layoutFromKey('KeyW', 'W'), 'qwerty');
  assert.equal(layoutFromKey('KeyA', 'q'), 'azerty');
  assert.equal(layoutFromKey('KeyA', 'a'), 'qwerty');
  assert.equal(layoutFromKey('KeyS', 's'), null);
  assert.equal(layoutFromKey('KeyW', 'ζ'), null);
});

test('sans frappe, la langue choisit la disposition, et chaque disposition affiche ses lettres', () => {
  assert.equal(layoutFromLanguages(['fr-FR', 'en']), 'azerty');
  assert.equal(layoutFromLanguages(['en-US']), 'qwerty');
  assert.deepEqual(Object.values(KEY_LABELS.azerty), ['Z', 'Q', 'S', 'D']);
  assert.deepEqual(Object.values(KEY_LABELS.qwerty), ['W', 'A', 'S', 'D']);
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

test('Aube et les skins sont distincts, les anciens restent dans les records', () => {
  assert.equal(DEFAULT_CHARACTER_ID, 'aube');
  assert.deepEqual(CHARACTERS.map(character => character.id), ['aube', 'iron-man', 'astronaute']);
  for (const id of ['givre', 'lichen', 'braise', 'orage', 'silex']) {
    assert.ok(characterById(id));
    assert.ok(!CHARACTERS.some(character => character.id === id));
  }
  assert.equal(characterById('givre')?.look.jacket, '#5fd4ec');
});

test('chaque skin a une silhouette propre de face et de dos, sans modifier la tenue classique', () => {
  for (const character of [CHARACTERS[0], ...LEGACY_CHARACTERS]) assert.equal(character.look.outfit, undefined);
  const render = (look: ClimberLook, front: boolean) => {
    const canvas = createCanvas(160, 260);
    const ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D;
    ctx.translate(80, 52);
    ctx.scale(4, 4);
    if (front) drawClimberFront(ctx, look, 1);
    else drawClimberBack(ctx, look, { kind: 'reach', reach: { dx: 0.8, dy: 0.6, progress: 0.5 }, time: 1, tools: true, facing: 1 });
    return canvas.data();
  };
  for (const { look } of SKINS) {
    for (const front of [true, false]) {
      const pixels = render(look, front);
      const classic = render({ ...look, outfit: undefined }, front);
      assert.ok(pixels.some((value, i) => i % 4 === 3 && value > 0 && classic[i] === 0));
      assert.ok(pixels.equals(render({ ...look, skin: '#00ff00', hair: '#00ff00', accessory: 'scarf' }, front)));
    }
  }
  const [iron, astronaut] = SKINS.map(({ look }) => render(look, false));
  assert.ok(!iron.equals(astronaut));
});

test('l’astronaute allume ses propulseurs sous le sac dorsal en saut', () => {
  const render = (airborne: boolean) => {
    const canvas = createCanvas(160, 300);
    const ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D;
    ctx.translate(80, 40);
    ctx.scale(4, 4);
    drawAstronautBack(ctx, { shoulderY: 12, hipY: 29, headY: 6, handL: [-6, 0], handR: [6, 0], footL: [-7, 46], footR: [7, 45], legBend: 0.35, time: 1, airborne });
    return canvas.data();
  };
  const [air, wall] = [render(true), render(false)];
  let plume = 0;
  for (let i = 3; i < air.length; i += 4) if (air[i] > wall[i]) plume++;
  assert.ok(plume > 400, `${plume} pixels de jet`);
});
