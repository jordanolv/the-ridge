import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:5173';
const OUT = process.env.OUT ?? 'e2e-shots';
const ORIGIN = new URL(BASE).origin;
const WORKSHOP = `${BASE}/?view=admin&as=admin&section=tcg`;
const EDITOR = `${WORKSHOP}&page=styles`;
const DITHER_NOISE = 16;
const DEFAULT_CLASSIC = /Cadre classique, repris du rendu actuel/;
const EXTERNAL_RULE = '[data-tcg="titre"] { background: url(https://exemple.fr/x.png); }';
const HOSTILE_CSS = [
  '[data-tcg="titre"] { position: fixed; inset: 0; z-index: 9999; background: red; }',
  '* { outline: 40px solid lime; }',
  '[data-tcg="cadre"] { transform: scale(8); box-shadow: 0 0 0 999px red; }',
].join('\n');

const step = (...args) => console.log('✔', ...args);

function watch(page, problems) {
  page.on('pageerror', error => problems.push(`exception : ${error}`));
  page.on('console', message => {
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) problems.push(`console : ${message.text()}`);
  });
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.origin !== ORIGIN) problems.push(`chargement externe : ${request.url()}`);
  });
}

async function settle(page) {
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
}

const cardShot = (page, testId) => page.locator(`[data-testid="${testId}"] .tcg-card__body`).screenshot({ animations: 'disabled' });
const titleColor = (page, testId) => page.locator(`[data-testid="${testId}"] [data-tcg="titre"]`).evaluate(el => getComputedStyle(el).color);
const pageLook = page =>
  page.evaluate(() => {
    const heading = document.querySelector('h2');
    return [getComputedStyle(document.body).backgroundColor, getComputedStyle(document.body).color, heading && getComputedStyle(heading).color];
  });

let shotIndex = 0;

async function pixelDiff(page, draft, saved) {
  return page.evaluate(
    async ([a, b]) => {
      const pixels = async data => {
        const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const context = canvas.getContext('2d');
        context.drawImage(bitmap, 0, 0);
        return context.getImageData(0, 0, bitmap.width, bitmap.height);
      };
      const [left, right] = await Promise.all([pixels(a), pixels(b)]);
      if (left.width !== right.width || left.height !== right.height) return { size: `${left.width}×${left.height} / ${right.width}×${right.height}` };
      let count = 0;
      let max = 0;
      const boxes = { minX: Infinity, minY: Infinity, maxX: -1, maxY: -1 };
      for (let index = 0; index < left.data.length; index += 4) {
        const delta = Math.max(...[0, 1, 2, 3].map(channel => Math.abs(left.data[index + channel] - right.data[index + channel])));
        if (!delta) continue;
        count++;
        max = Math.max(max, delta);
        const x = (index / 4) % left.width;
        const y = Math.floor(index / 4 / left.width);
        Object.assign(boxes, { minX: Math.min(boxes.minX, x), minY: Math.min(boxes.minY, y), maxX: Math.max(boxes.maxX, x), maxY: Math.max(boxes.maxY, y) });
      }
      return { count, max, total: left.width * left.height, box: count ? boxes : null };
    },
    [draft.toString('base64'), saved.toString('base64')],
  );
}

const PREVIEWS = ['tcg-style-draft', 'tcg-style-saved'];

function stackPreviews(page, shown) {
  return page.evaluate(
    ([ids, visible]) => {
      for (const id of ids) {
        const figure = document.querySelector(`[data-testid="${id}"]`);
        if (!visible) figure.removeAttribute('style');
        else figure.style.cssText = `position: fixed; top: 0; left: 0; width: 300px; z-index: 2147483647; visibility: ${id === visible ? 'visible' : 'hidden'}`;
      }
    },
    [PREVIEWS, shown],
  );
}

async function shotAtSamePlace(page, testId) {
  await stackPreviews(page, testId);
  await page.waitForTimeout(100);
  return cardShot(page, testId);
}

async function sameCards(page, message) {
  const draft = await shotAtSamePlace(page, 'tcg-style-draft');
  const saved = await shotAtSamePlace(page, 'tcg-style-saved');
  await stackPreviews(page, null);
  if (draft.equals(saved)) return;
  const diff = await pixelDiff(page, draft, saved);
  if (!diff.size && diff.max <= DITHER_NOISE) return console.log(`  (tramage des dégradés : ${diff.count} pixels, écart max ${diff.max})`);
  const name = `${OUT}/ecart-${++shotIndex}`;
  writeFileSync(`${name}-brouillon.png`, draft);
  writeFileSync(`${name}-enregistre.png`, saved);
  assert.fail(`${message} : ${JSON.stringify(diff)}`);
}

async function openEditor(page) {
  await page.goto(EDITOR);
  await page.getByText('Éditeur d’overlays CSS').waitFor();
  await settle(page);
}

async function desktop(browser, problems) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  context.setDefaultTimeout(10_000);
  const page = await context.newPage();
  watch(page, problems);
  const area = page.getByLabel('CSS de l’overlay');

  await page.goto(WORKSHOP);
  await page.getByText('Overlays CSS').waitFor();
  await page.screenshot({ path: `${OUT}/1-atelier-desktop.png`, fullPage: true });
  await page.getByRole('button', { name: 'Ouvrir l’éditeur' }).click();
  await page.getByText('Éditeur d’overlays CSS').waitFor();
  await settle(page);

  assert.match(await area.inputValue(), DEFAULT_CLASSIC);
  await sameCards(page, 'le CSS de départ reproduit le cadre classique');
  await page.getByRole('group', { name: 'Mode' }).getByRole('button', { name: 'Full art' }).click();
  await settle(page);
  assert.match(await area.inputValue(), /Cadre full art/);
  await sameCards(page, 'le CSS de départ reproduit le cadre full art');
  await page.getByRole('group', { name: 'Mode' }).getByRole('button', { name: 'Classique' }).click();
  step('1. CSS de départ identique au cadre actuel, classique et full art (pixels)');

  await area.click();
  await page.keyboard.press('Control+End');
  const before = await titleColor(page, 'tcg-style-draft');
  await page.keyboard.type('\n[data-tcg="titre"] {  }');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.type('color: #ff3b3b');
  assert.equal(await titleColor(page, 'tcg-style-draft'), 'rgb(255, 59, 59)', 'chaque frappe met le brouillon à jour, sans attendre le point-virgule');
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\n[data-tcg="cadre"] { background: linear-gradient(135deg, #0f766e, #134e4a); }\n');
  assert.equal(await titleColor(page, 'tcg-style-saved'), before, 'le rendu enregistré ne bouge pas avant l’enregistrement');
  step('2. brouillon en direct, rendu enregistré inchangé');

  await page.keyboard.type(EXTERNAL_RULE);
  await page.getByText(/url\(\) interdit/).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Enregistrer' }).isDisabled(), true);
  assert.equal(await titleColor(page, 'tcg-style-draft'), 'rgb(255, 59, 59)', 'un CSS invalide garde la dernière version valide');
  await page.screenshot({ path: `${OUT}/2-erreur-desktop.png` });
  for (let index = 0; index < EXTERNAL_RULE.length; index++) await page.keyboard.press('Backspace');
  await page.getByText(/CSS valide/).waitFor();
  step('3. url() refusé, aperçu conservé, enregistrement bloqué');

  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByText(/enregistré\./).waitFor();
  await settle(page);
  assert.equal(await titleColor(page, 'tcg-style-saved'), 'rgb(255, 59, 59)');
  await sameCards(page, 'aperçu identique au rendu après enregistrement');
  await page.screenshot({ path: `${OUT}/3-editeur-desktop.png` });
  const look = await pageLook(page);

  await openEditor(page);
  assert.equal(await titleColor(page, 'tcg-style-saved'), 'rgb(255, 59, 59)');
  assert.match(await area.inputValue(), /#ff3b3b/);
  await sameCards(page, 'aperçu identique au rendu après rechargement');
  await page.getByRole('button', { name: 'Atelier TCG' }).click();
  await page.getByText('Overlays CSS').waitFor();
  const rare = page.locator('.tcg-card[data-rarity="rare"].tcg-card--framed [data-tcg="titre"]').first();
  assert.equal(await rare.evaluate(el => getComputedStyle(el).color), 'rgb(255, 59, 59)', 'la carte rare classique suit le style global');
  const common = page.locator('.tcg-card[data-rarity="common"] [data-tcg="titre"]').first();
  assert.equal(await common.evaluate(el => getComputedStyle(el).color), 'rgb(255, 255, 255)', 'les autres raretés gardent leur cadre');
  await page.screenshot({ path: `${OUT}/4-atelier-apres-desktop.png`, fullPage: true });
  step('4. style relu après rechargement, aperçu = rendu (pixels), seule la rare classique le suit dans l’atelier');

  await openEditor(page);
  await area.fill(HOSTILE_CSS);
  await page.waitForTimeout(300);
  const leak = await page.evaluate(() => {
    const body = document.querySelector('[data-testid="tcg-style-draft"] .tcg-card__body').getBoundingClientRect();
    const probes = [
      [2, 2],
      [innerWidth - 3, innerHeight - 3],
      [body.left - 30, body.top + 20],
    ];
    return probes.some(([x, y]) => document.elementFromPoint(x, y)?.closest('[data-testid="tcg-style-draft"] .tcg-card__body'));
  });
  assert.equal(leak, false, 'le CSS ne déborde pas de la carte');
  assert.deepEqual(await pageLook(page), look, 'la page garde son style');
  await page.screenshot({ path: `${OUT}/5-confinement-desktop.png` });
  await page.getByRole('button', { name: 'Annuler les modifications' }).click();
  await page.getByRole('button', { name: 'Restaurer le défaut' }).click();
  assert.match(await area.inputValue(), DEFAULT_CLASSIC);
  step('5. CSS hostile confiné à la carte, page intacte');

  await context.close();
}

async function mobile(browser, problems) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  context.setDefaultTimeout(10_000);
  const page = await context.newPage();
  watch(page, problems);

  await openEditor(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(overflow <= 0, `débordement horizontal mobile : ${overflow}px`);
  await sameCards(page, 'mobile : aperçu identique au rendu');
  await page.screenshot({ path: `${OUT}/6-editeur-mobile.png`, fullPage: true });
  await page.getByLabel('CSS de l’overlay').tap();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\n[data-tcg="titre"] { color: #22d3ee; }');
  assert.equal(await titleColor(page, 'tcg-style-draft'), 'rgb(34, 211, 238)');
  step('6. mobile : pas de débordement, aperçu = rendu (pixels), frappe en direct');

  await context.close();
}

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const problems = [];
try {
  await desktop(browser, problems);
  await mobile(browser, problems);
  assert.deepEqual(problems, [], 'ni erreur, ni chargement externe');
  step('aucune erreur console, aucun chargement hors de l’origine');
} finally {
  await browser.close();
}
