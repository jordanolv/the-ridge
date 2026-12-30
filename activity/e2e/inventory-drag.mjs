import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:5173';
const OUT = process.env.OUT ?? 'e2e-shots';
const DIR = `${OUT}/inventory-drag`;
const step = (...args) => console.log('✔', ...args);

const bag = index => `[data-bag-spot="bag:${index}"]`;
const THEME_SLOT = '[data-bag-spot="equipped-theme"]';

async function openInventory(page, hash = '') {
  await page.goto(`${BASE}/?view=inventory${hash}`);
  await page.locator(bag(0)).waitFor({ timeout: 20_000 });
  await page.waitForFunction(() => document.getAnimations().every(animation => animation.playState !== 'running' || animation.effect?.getComputedTiming().endTime === Infinity), null, { timeout: 10_000 });
}

/** Libellé de chaque case du sac (`·` = vide) et du design équipé. */
async function locker(page) {
  return page.evaluate(() => ({
    bag: [...document.querySelectorAll('[data-bag-spot^="bag:"]')].map(cell => cell.getAttribute('aria-label') ?? '·'),
    theme: document.querySelector('[data-bag-spot="equipped-theme"]')?.getAttribute('aria-label') ?? '·',
  }));
}

const filled = state => state.bag.filter(label => label !== '·').sort();
const center = async locator => {
  const box = await locator.boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

async function mouseDrag(page, from, to, { release = true } = {}) {
  const start = await center(page.locator(from));
  const end = await center(page.locator(to));
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 12, start.y + 8, { steps: 3 });
  await page.mouse.move(end.x, end.y, { steps: 12 });
  if (release) await page.mouse.up();
  await page.waitForTimeout(400);
}

async function touchDrag(page, client, from, to, { holdMs }) {
  const start = await center(page.locator(from));
  const end = await center(page.locator(to));
  const touch = (type, point) => client.send('Input.dispatchTouchEvent', { type, touchPoints: point ? [{ x: point.x, y: point.y, id: 1 }] : [] });
  await touch('touchStart', start);
  await page.waitForTimeout(holdMs);
  for (let i = 1; i <= 12; i++) {
    await touch('touchMove', { x: start.x + ((end.x - start.x) * i) / 12, y: start.y + ((end.y - start.y) * i) / 12 });
    await page.waitForTimeout(16);
  }
  await touch('touchEnd');
  await page.waitForTimeout(500);
}

const notice = page => page.locator('[data-bag-notice]').innerText();

mkdirSync(DIR, { recursive: true });
const browser = await chromium.launch();
const errors = [];

{
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'fr-FR' });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(String(error)));
  await openInventory(page);
  const initial = await locker(page);
  assert.equal(initial.theme, 'Thème /me : 2026');
  assert.ok(!initial.bag.includes('Thème /me : 2026'), 'le design équipé n’est pas aussi dans le sac');
  const items = filled(initial);
  const sentier = initial.bag.indexOf('Ancien pack de montagnes : Pack Sentier');
  const aurore = initial.bag.indexOf('Thème /me : Aurore');
  const empty = initial.bag.indexOf('·');
  await page.screenshot({ path: `${DIR}/0-depart.png` });

  await mouseDrag(page, bag(sentier), bag(empty + 3), { release: false });
  assert.equal(await page.locator(`${bag(empty + 3)}.ring-2`).count(), 1, 'la case visée s’allume pendant le glisser');
  await page.screenshot({ path: `${DIR}/1-glisser.png` });
  await page.mouse.up();
  await page.waitForTimeout(400);
  let state = await locker(page);
  assert.equal(state.bag[empty + 3], 'Ancien pack de montagnes : Pack Sentier');
  assert.equal(state.bag[sentier], '·');
  assert.deepEqual(filled(state), items);
  assert.equal(await page.getByRole('dialog').count(), 0, 'un glisser n’ouvre pas la fiche');
  step('souris : un objet glisse vers une case vide');

  await mouseDrag(page, bag(empty + 3), bag(aurore));
  state = await locker(page);
  assert.equal(state.bag[aurore], 'Ancien pack de montagnes : Pack Sentier');
  assert.equal(state.bag[empty + 3], 'Thème /me : Aurore');
  assert.deepEqual(filled(state), items);
  step('souris : déposé sur une case occupée, les deux objets s’échangent');

  await openInventory(page);
  assert.deepEqual(await locker(page), state);
  step('rechargement : chaque objet garde sa case');

  await mouseDrag(page, bag(empty + 3), THEME_SLOT);
  state = await locker(page);
  assert.equal(state.theme, 'Thème /me : Aurore');
  assert.equal(state.bag[empty + 3], 'Thème /me : 2026', 'l’ancien design reprend la case libérée');
  assert.match(await notice(page), /Aurore » équipé/);
  await page.screenshot({ path: `${DIR}/2-equipe.png` });
  step('déposer un design sur sa case l’équipe, l’ancien revient dans le sac');

  await mouseDrag(page, bag(aurore), THEME_SLOT);
  const refused = await locker(page);
  assert.deepEqual(refused, state);
  assert.match(await notice(page), /Seul un design de carte/);
  assert.equal(await page.getByRole('alert').count(), 1);
  step('un pack déposé sur la case du design est refusé sans rien bouger');

  await mouseDrag(page, THEME_SLOT, bag(aurore));
  assert.deepEqual(await locker(page), state, 'case occupée par un pack : le design reste équipé');
  await mouseDrag(page, THEME_SLOT, bag(empty + 3));
  state = await locker(page);
  assert.equal(state.theme, 'Thème /me : 2026', 'déposé sur un autre design : échange');
  assert.equal(state.bag[empty + 3], 'Thème /me : Aurore');
  const freeCell = state.bag.indexOf('·');
  await mouseDrag(page, THEME_SLOT, bag(freeCell));
  state = await locker(page);
  assert.equal(state.theme, 'Thème /me : Thème standard');
  assert.equal(state.bag[freeCell], 'Thème /me : 2026');
  await mouseDrag(page, THEME_SLOT, bag(freeCell + 1));
  assert.deepEqual(await locker(page), state, 'le thème standard ne se retire pas');
  assert.equal(filled(state).length, items.length + 1);
  step('retrait vers le sac : échange avec un design, case libre = thème standard, pack ou thème standard = refus');

  await openInventory(page);
  assert.deepEqual(await locker(page), state);
  step('rechargement : design équipé et rangement conservés');

  await mouseDrag(page, bag(freeCell), bag(freeCell + 2), { release: false });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await page.waitForTimeout(300);
  assert.deepEqual(await locker(page), state);
  assert.equal(await page.evaluate(() => 'bagDragging' in document.documentElement.dataset), false);
  step('Échap annule le glisser');

  await page.locator(bag(freeCell)).click();
  await page.getByRole('dialog').waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  step('un clic simple ouvre toujours la fiche');

  await page.locator(bag(freeCell)).focus();
  await page.keyboard.press('Alt+ArrowRight');
  await page.waitForTimeout(400);
  const keyed = await locker(page);
  assert.equal(keyed.bag[freeCell + 1], 'Thème /me : 2026');
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-bag-spot')), `bag:${freeCell + 1}`);
  await page.keyboard.press('Enter');
  await page.getByRole('dialog').waitFor();
  await page.keyboard.press('Escape');
  step('clavier : Alt + flèche déplace et garde le focus, Entrée ouvre la fiche');

  await page.getByRole('dialog').waitFor({ state: 'detached' });
  const beforeSheet = await locker(page);
  const auroreCell = beforeSheet.bag.indexOf('Thème /me : Aurore');
  await page.locator(bag(auroreCell)).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Équiper' }).click();
  await page.keyboard.press('Escape');
  await mouseDrag(page, bag(beforeSheet.bag.indexOf('Ancien pack de montagnes : Pack Falaise')), bag(beforeSheet.bag.lastIndexOf('·')));
  await page.waitForFunction(() => document.querySelector('[aria-busy]')?.getAttribute('aria-busy') === 'false');
  await page.waitForTimeout(300);
  const settled = await locker(page);
  assert.equal(settled.theme, 'Thème /me : Aurore');
  assert.equal(settled.bag[auroreCell], '·', 'le design équipé depuis la fiche quitte sa case');
  assert.equal(filled(settled).length, filled(beforeSheet).length - 1);
  await openInventory(page);
  assert.deepEqual(await locker(page), settled, 'l’enregistrement lancé par la fiche n’écrase pas un rangement plus récent');
  step('équiper depuis la fiche puis ranger aussitôt : les enregistrements se suivent, le dernier gagne');
  await context.close();
}

{
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'fr-FR' });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(String(error)));
  await openInventory(page, '#inventaire-hors-ligne');
  const before = await locker(page);
  await mouseDrag(page, bag(0), bag(before.bag.indexOf('·')));
  await page.waitForTimeout(300);
  assert.deepEqual(await locker(page), before);
  assert.match(await notice(page), /Ton sac n’a pas bougé/);
  await page.screenshot({ path: `${DIR}/3-erreur.png` });
  step('échec d’enregistrement : retour à la disposition précédente, message d’erreur');
  await context.close();
}

{
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, locale: 'fr-FR' });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(String(error)));
  const client = await context.newCDPSession(page);
  await openInventory(page);
  const before = await locker(page);
  const empty = before.bag.indexOf('·');

  await touchDrag(page, client, bag(0), bag(empty), { holdMs: 60 });
  assert.deepEqual(await locker(page), before, 'un glissé rapide du doigt fait défiler, il ne déplace rien');

  await page.locator(bag(empty)).scrollIntoViewIfNeeded();
  await touchDrag(page, client, bag(0), bag(empty), { holdMs: 480 });
  const after = await locker(page);
  assert.equal(after.bag[empty], before.bag[0]);
  assert.equal(after.bag[0], '·');
  assert.deepEqual(filled(after), filled(before));
  await page.screenshot({ path: `${DIR}/4-mobile.png` });
  step('mobile : appui long puis glisser déplace l’objet');
  await context.close();
}

await browser.close();
assert.deepEqual(errors, [], 'aucune exception dans la page');
