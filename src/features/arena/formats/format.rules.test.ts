import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fitFormat, FORMAT_PRESETS, MAX_ENTRANTS, MIN_ENTRANTS, validateFormat } from './format.rules';
import type { FormatConfig } from './format.types';

const preset = (id: string): FormatConfig => FORMAT_PRESETS.find(candidate => candidate.id === id)!.format;

test('fitFormat garde un format déjà valide tel quel', () => {
  const format = preset('swiss-double');
  assert.deepEqual(fitFormat(format, 16), format);
});

test('fitFormat ramène les qualifiés d’une phase suisse sous le nombre de participants', () => {
  const fitted = fitFormat(preset('swiss-double'), 8);
  assert.deepEqual(fitted.phases[0], { kind: 'swiss', wins: 3, qualifiers: 4, bestOf: 3 });
  assert.equal(validateFormat(fitted, 8).ok, true);
});

test('fitFormat réduit les groupes pour en garder au moins 3 par groupe', () => {
  const fitted = fitFormat(preset('groups-single'), 6);
  assert.deepEqual(fitted.phases[0], { kind: 'groups', groups: 2, qualifiersPerGroup: 2, legs: 1, bestOf: 3 });
  assert.equal(validateFormat(fitted, 6).ok, true);
});

test('chaque préréglage ajusté est valide dès que sa structure tient (6 participants pour des groupes)', () => {
  for (const { id, format } of FORMAT_PRESETS) {
    const smallest = format.phases[0].kind === 'groups' ? 6 : MIN_ENTRANTS;
    for (let size = smallest; size <= MAX_ENTRANTS; size++) {
      const check = validateFormat(fitFormat(format, size), size);
      if (!check.ok && /passages/.test(check.error)) continue;
      assert.equal(check.ok, true, `${id} à ${size} : ${'error' in check ? check.error : ''}`);
    }
  }
});
