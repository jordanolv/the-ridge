import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ActivityFeatures } from '../../../../src/features/activity/activity.types';
import { sectionAvailable } from './section-gating.ts';

test('Rocket League coupé masque aussi la section Arène, pas les autres', () => {
  const off = { rocketLeague: false } as ActivityFeatures;
  assert.equal(sectionAvailable('arena', off), false);
  assert.equal(sectionAvailable('rocket-league', off), false);
  assert.equal(sectionAvailable('overview', off), true);
  assert.equal(sectionAvailable('arena', { rocketLeague: true } as ActivityFeatures), true);
  assert.equal(sectionAvailable('arena'), true);
});
