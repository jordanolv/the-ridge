import { test } from 'node:test';
import assert from 'node:assert/strict';
import { QUALITY_PRESETS } from './quality.ts';
import { cappedPixelRatio, fovForAspect, GOVERNOR, isSoftwareRenderer, MAX_DRAWING_BUFFER, pickQuality, QualityGovernor } from './viewport.ts';

const buffer = (width: number, height: number, dpr: number, maxPixelRatio = QUALITY_PRESETS.haute.maxPixelRatio) => {
  const ratio = cappedPixelRatio(width, height, dpr, maxPixelRatio);
  return [Math.floor(width * ratio), Math.floor(height * ratio)];
};

test('le canvas 3D ne dépasse jamais 1280×720, quel que soit l’écran', () => {
  for (const [width, height, dpr] of [
    [1280, 720, 1],
    [1920, 1080, 1],
    [1280, 720, 2],
    [2560, 1440, 1.5],
    [1100, 688, 2],
    [390, 293, 3],
    [800, 600, 2],
    [360, 640, 3],
  ]) {
    const [x, y] = buffer(width, height, dpr);
    assert.ok(Math.max(x, y) <= MAX_DRAWING_BUFFER.long && Math.min(x, y) <= MAX_DRAWING_BUFFER.short, `${width}×${height} @${dpr} → ${x}×${y}`);
  }
  assert.deepEqual(buffer(1920, 1080, 2), [1280, 720], '16:9 en 1080p ou plus : pile 720p');
  assert.deepEqual(buffer(640, 360, 2), [1280, 720], 'petit canvas sur écran HiDPI : la densité remonte jusqu’à 720p');
  assert.deepEqual(buffer(640, 360, 2, QUALITY_PRESETS.eco.maxPixelRatio), [640, 360], 'en éco, jamais plus d’un pixel par pixel CSS');
  assert.deepEqual(buffer(800, 450, 1), [800, 450], 'pas de sur-échantillonnage sur un écran standard');
});

test('le champ de la retransmission s’élargit sur un écran plus étroit que le 16:9', () => {
  assert.equal(fovForAspect(40, 16 / 9), 40);
  assert.equal(fovForAspect(40, 21 / 9), 40);
  assert.ok(fovForAspect(40, 4 / 3) > 40);
  assert.ok(fovForAspect(40, 0.5) <= 75);
});

test('profil fluide : mobiles, petites machines et rendu logiciel passent en éco', () => {
  const desktop = { coarsePointer: false, cores: 8, memoryGb: 8, softwareRenderer: false };
  assert.equal(pickQuality(desktop), 'haute');
  assert.equal(pickQuality({ ...desktop, cores: undefined, memoryGb: undefined }), 'haute');
  assert.equal(pickQuality({ ...desktop, coarsePointer: true }), 'eco');
  assert.equal(pickQuality({ ...desktop, cores: 4 }), 'eco');
  assert.equal(pickQuality({ ...desktop, memoryGb: 4 }), 'eco');
  assert.equal(pickQuality({ ...desktop, softwareRenderer: true }), 'eco');
  assert.equal(isSoftwareRenderer('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)'), true);
  assert.equal(isSoftwareRenderer('llvmpipe (LLVM 15.0.7, 256 bits)'), true);
  assert.equal(isSoftwareRenderer('ANGLE (NVIDIA, NVIDIA GeForce GTX 1060 Direct3D11 vs_5_0 ps_5_0)'), false);
  assert.equal(isSoftwareRenderer(null), false);
});

test('la qualité haute redescend en éco si les images traînent, jamais sur un accroc isolé', () => {
  const smooth = new QualityGovernor();
  for (let i = 0; i < GOVERNOR.frames * 3; i++) assert.equal(smooth.sample(i % 60 === 0 ? 400 : 16.7), false);

  const tabSwitch = new QualityGovernor();
  for (let i = 0; i < GOVERNOR.frames; i++) assert.equal(tabSwitch.sample(i === 10 ? 5000 : 16.7), false);

  const slow = new QualityGovernor();
  let tripped = -1;
  for (let i = 0; i < GOVERNOR.frames * 2 && tripped < 0; i++) if (slow.sample(70)) tripped = i;
  assert.equal(tripped, GOVERNOR.frames - 1, 'décision après une fenêtre complète');
  assert.equal(slow.sample(70), false, 'une seule bascule');
});
