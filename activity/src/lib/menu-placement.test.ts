import assert from 'node:assert/strict';
import { test } from 'node:test';
import { placeBeside, type Box, type MenuPlacement, type Size } from './menu-placement.ts';

const MENU: Size = { width: 192, height: 190 };
const DESKTOP: Size = { width: 1440, height: 1000 };
const PHONE: Size = { width: 390, height: 844 };
const card = (left: number, top: number): Box => ({ left, top, width: 150, height: 210 });

const overlaps = (anchor: Box, placed: MenuPlacement, menu: Size) =>
  placed.left < anchor.left + anchor.width && placed.left + menu.width > anchor.left && placed.top < anchor.top + anchor.height && placed.top + menu.height > anchor.top;

const inside = (placed: MenuPlacement, menu: Size, viewport: Size) =>
  placed.left >= 0 && placed.top >= 0 && placed.left + menu.width <= viewport.width && placed.top + menu.height <= viewport.height;

test('le menu s’ouvre à droite de la carte quand la place le permet', () => {
  const anchor = card(300, 200);
  const placed = placeBeside(anchor, MENU, DESKTOP);
  assert.deepEqual(placed, { side: 'right', left: 458, top: 200 });
  assert.ok(!overlaps(anchor, placed, MENU));
});

test('contre le bord droit, le menu bascule à gauche', () => {
  const anchor = card(1260, 200);
  const placed = placeBeside(anchor, MENU, DESKTOP);
  assert.equal(placed.side, 'left');
  assert.equal(placed.left, 1260 - 8 - 192);
  assert.ok(!overlaps(anchor, placed, MENU));
});

test('une carte en bas d’écran garde son menu à côté, remonté dans l’écran', () => {
  const anchor = card(300, 900);
  const placed = placeBeside(anchor, MENU, DESKTOP);
  assert.equal(placed.side, 'right');
  assert.equal(placed.top, 1000 - 8 - 190);
  assert.ok(inside(placed, MENU, DESKTOP));
});

test('sur un téléphone sans place sur les côtés, le menu passe dessous', () => {
  const anchor = card(40, 100);
  const placed = placeBeside(anchor, MENU, PHONE);
  assert.deepEqual(placed, { side: 'bottom', left: 40, top: 318 });
  assert.ok(!overlaps(anchor, placed, MENU));
});

test('sur un téléphone, une carte en bas d’écran a son menu au-dessus', () => {
  const anchor = card(202, 600);
  const placed = placeBeside(anchor, MENU, PHONE);
  assert.equal(placed.side, 'top');
  assert.equal(placed.top, 600 - 8 - 190);
  assert.equal(placed.left, 390 - 8 - 192);
  assert.ok(!overlaps(anchor, placed, MENU) && inside(placed, MENU, PHONE));
});

test('sans aucune place libre, le menu reste dans l’écran du côté le plus dégagé', () => {
  const tiny: Size = { width: 320, height: 300 };
  const anchor = card(80, 20);
  const placed = placeBeside(anchor, MENU, tiny);
  assert.equal(placed.side, 'bottom');
  assert.ok(inside(placed, MENU, tiny));
});
