import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PHYSICS, STAMINA } from './constants';
import { overlaps } from './geometry';
import { generateLevel, LEDGE_THICKNESS, STEP_LIMITS, zoneAt, type Block } from './level';

const SEEDS = [1, 7, 42, 1337, 20261223, 987654321];

function edgeGap(a: Block, b: Block): number {
  return b.x >= a.x + a.w ? b.x - (a.x + a.w) : a.x - (b.x + b.w);
}

test('une même graine donne toujours la même montagne', () => {
  assert.deepEqual(generateLevel(42), generateLevel(42));
  assert.notDeepEqual(generateLevel(42).blocks, generateLevel(43).blocks);
});

for (const seed of SEEDS) {
  test(`graine ${seed} : chaque prise reste atteignable depuis la précédente`, () => {
    const level = generateLevel(seed);
    const [ground, first, ...path] = level.blocks;
    assert.ok(ground.y - first.y <= STEP_LIMITS.maxRise + 1);
    let previous = first;
    for (const block of path) {
      if (block.kind === 'pillar') {
        assert.equal(block.y + block.h, previous.y + LEDGE_THICKNESS, 'un pilier repose au niveau de la prise de départ');
        assert.equal(edgeGap(previous, block), 0, 'un pilier touche la prise de départ');
      } else {
        const rise = previous.y - block.y;
        assert.ok(rise >= STEP_LIMITS.minRise - 1 && rise <= STEP_LIMITS.maxRise + 1, `montée ${rise}`);
        const gap = edgeGap(previous, block);
        assert.ok(gap >= STEP_LIMITS.minGap - 1 && gap <= STEP_LIMITS.maxGap + 1, `écart ${gap}`);
      }
      previous = block;
    }
  });

  test(`graine ${seed} : aucun bloc ne déborde ni n'en chevauche un autre`, () => {
    const level = generateLevel(seed);
    for (const [i, block] of level.blocks.entries()) {
      assert.ok(block.x >= 0 && block.x + block.w <= level.width, `bloc ${i} hors champ`);
      for (const other of level.blocks.slice(i + 1)) assert.equal(overlaps(block, other), false);
    }
  });

  test(`graine ${seed} : chaque paroi se grimpe d'une traite, même dans le vent`, () => {
    const level = generateLevel(seed);
    for (const pillar of level.blocks.filter(b => b.kind === 'pillar')) {
      const windy = zoneAt(level, pillar.y).kind === 'ridge' ? 2 : 1;
      const cost = (pillar.h / PHYSICS.climbUpSpeed) * STAMINA.climbDrainPerSecond * windy;
      assert.ok(cost < STAMINA.max, `paroi de ${pillar.h} px : ${cost.toFixed(0)} d'endurance`);
    }
  });

  test(`graine ${seed} : la montagne se termine par le sommet, tout en haut`, () => {
    const level = generateLevel(seed);
    assert.equal(level.blocks.at(-1), level.summit);
    assert.equal(level.summit.kind, 'summit');
    assert.ok(level.summit.y < 400);
    assert.equal(zoneAt(level, level.summit.y).kind, 'summit');
  });
}

test('les zones se succèdent sans trou du pied au sommet', () => {
  const { zones, height } = generateLevel(1);
  assert.equal(zones[0].bottom, height);
  assert.equal(zones.at(-1)!.top, 0);
  zones.slice(1).forEach((zone, i) => assert.equal(zone.bottom, zones[i].top));
});

test('le couloir laisse toujours des zones hors avalanche', () => {
  const { avalancheLanes, width } = generateLevel(1);
  const covered = avalancheLanes.reduce((sum, lane) => sum + lane.w, 0);
  assert.ok(covered < width * 0.8);
  avalancheLanes.slice(1).forEach((lane, i) => assert.ok(lane.x >= avalancheLanes[i].x + avalancheLanes[i].w));
});
