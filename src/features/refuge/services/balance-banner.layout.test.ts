import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BALANCE_THUMBNAIL_SIZE,
  balanceGroups,
  balanceLabel,
  balanceLayout,
  balanceThumbnailLayout,
  fittedFontSize,
  MAX_FONT_SIZE,
  MOUNTAIN_FOOT_X,
  SLANT,
  THUMBNAIL_ART_TOP_Y,
  type BalanceFonts,
} from './balance-banner.layout';

const monospaced: BalanceFonts = { capHeight: 0.8, width: (text, fontSize) => text.length * fontSize * 0.5 };

test('balanceGroups : montant arrondi, groupé par milliers, signe gardé', () => {
  assert.deepEqual(balanceGroups(0), ['0']);
  assert.deepEqual(balanceGroups(7), ['7']);
  assert.deepEqual(balanceGroups(2450), ['2', '450']);
  assert.deepEqual(balanceGroups(1_234_567.6), ['1', '234', '568']);
  assert.deepEqual(balanceGroups(999_999_999_999), ['999', '999', '999', '999']);
  assert.deepEqual(balanceGroups(-1500), ['-1', '500']);
  assert.deepEqual(balanceGroups(Number.NaN), ['0']);
});

test('balanceLabel : texte alternatif de la bannière', () => {
  assert.equal(balanceLabel(2450), '2 450 RC');
  assert.equal(balanceLabel(0), '0 RC');
});

test('fittedFontSize : corps maximal pour un petit montant, de plus en plus petit au-delà', () => {
  const sizes = [0, 2450, 99_999, 1_234_567, 999_999_999_999].map(money => fittedFontSize(balanceGroups(money), monospaced));
  assert.equal(sizes[0], MAX_FONT_SIZE);
  for (let i = 1; i < sizes.length; i++) assert.ok(sizes[i] <= sizes[i - 1], `${sizes}`);
  assert.ok(sizes.at(-1)! < MAX_FONT_SIZE / 2);
});

test('balanceLayout : chiffres puis RC sur une ligne, sans dépasser la montagne', () => {
  for (const money of [0, 2450, 1_234_567, 999_999_999_999]) {
    const { digits, unit, slantOrigin } = balanceLayout(balanceGroups(money), monospaced);
    assert.equal(digits.map(group => group.text).join(' '), balanceGroups(money).join(' '));
    for (let i = 1; i < digits.length; i++) assert.ok(digits[i].x > digits[i - 1].x + monospaced.width(digits[i - 1].text, digits[i - 1].fontSize, 0));
    const last = digits.at(-1)!;
    assert.ok(unit.x > last.x + monospaced.width(last.text, last.fontSize, 0));
    assert.ok(unit.baseline < slantOrigin && unit.fontSize < last.fontSize);
    const unitTop = unit.baseline - monospaced.capHeight * unit.fontSize;
    const rightEdge = unit.x + monospaced.width('RC', unit.fontSize, 0) + SLANT * (slantOrigin - unitTop);
    assert.ok(rightEdge <= MOUNTAIN_FOOT_X + 0.5, `${money} : ${rightEdge}`);
  }
});

test('balanceThumbnailLayout : centré dans le carré 256×256 au-dessus de la montagne, sans déborder', () => {
  for (const money of [0, 2450, 1_234_567, 999_999_999_999]) {
    const { digits, unit, slantOrigin } = balanceThumbnailLayout(balanceGroups(money), monospaced);
    assert.equal(digits.map(group => group.text).join(' '), balanceGroups(money).join(' '));
    assert.ok(digits[0].x >= 14, `${money} : x=${digits[0].x}`);
    assert.ok(slantOrigin < THUMBNAIL_ART_TOP_Y, `${money} : baseline=${slantOrigin}`);
    const unitTop = unit.baseline - monospaced.capHeight * unit.fontSize;
    const rightEdge = unit.x + monospaced.width('RC', unit.fontSize, 0) + SLANT * (slantOrigin - unitTop);
    assert.ok(rightEdge <= BALANCE_THUMBNAIL_SIZE - 13.5, `${money} : ${rightEdge}`);
  }
});
