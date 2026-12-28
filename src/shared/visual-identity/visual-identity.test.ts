import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DISPLAY_FONT, ridgeFontFiles } from './fonts';
import { feltRing, mountainMark, ridgeLogo } from './marks';
import { tag } from './nodes';
import { CREAM, INK, inkOn, SHEET } from './palette';

test('l’encre suit la teinte du panneau : noire sur papier, crème sur un thème foncé', () => {
  assert.equal(inkOn(SHEET), INK);
  assert.equal(inkOn('#4DB2F0'), INK);
  assert.equal(inkOn('#1e2837'), CREAM);
  assert.equal(inkOn('#2b1d3a'), CREAM);
});

test('un même trait de feutre redonne le même dessin, une autre graine un autre', () => {
  assert.equal(feltRing(100, 80, 60, 40, 3), feltRing(100, 80, 60, 40, 3));
  assert.notEqual(feltRing(100, 80, 60, 40, 3), feltRing(100, 80, 60, 40, 4));
});

test('la condensée des bannières est livrée avec les polices du rendu', () => {
  assert.ok(ridgeFontFiles().some(font => font.name === DISPLAY_FONT && font.data.length > 0));
});

test('le logo se recolore sans toucher au tracé', () => {
  const ink = mountainMark().toString();
  const cream = mountainMark(CREAM).toString();
  assert.ok(ink.includes(INK) && !cream.includes(INK) && cream.includes(CREAM));
  assert.equal(ink.length, cream.length);
  assert.ok(ridgeLogo().toString().startsWith('<svg'));
});

test('l’étiquette passe son texte en capitales', () => {
  const node = tag('Rocket League · Hebdo');
  assert.equal(node.type, 'container');
  const [label] = node.type === 'container' ? node.children : [];
  assert.equal(label.type === 'text' && label.text, 'ROCKET LEAGUE · HEBDO');
});
