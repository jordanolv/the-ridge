import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:5173';
const OUT = process.env.OUT ?? 'e2e-shots';
const ORIGIN = new URL(BASE).origin;
const GAME = `${BASE}/?view=ascension`;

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

async function open(browser, problems, url, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...options });
  context.setDefaultTimeout(20_000);
  const page = await context.newPage();
  watch(page, problems);
  await page.goto(url);
  return { context, page };
}

async function settle(page, ms = 600) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(ms);
}

/** Nombre de couleurs distinctes sur la toile : un décor dessiné en compte des dizaines. */
async function canvasColors(page) {
  return page.locator('canvas').first().evaluate(canvas => {
    const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    const colors = new Set();
    for (let i = 0; i < data.length; i += 4 * 211) colors.add(`${data[i] >> 4}-${data[i + 1] >> 4}-${data[i + 2] >> 4}`);
    return colors.size;
  });
}

const altitude = async page => Number((await page.getByTestId('ascension-altitude').innerText()).replace(/\D/g, ''));

async function menus(browser, problems) {
  const { context, page } = await open(browser, problems, GAME);
  await page.getByTestId('ascension-title').waitFor();
  assert.equal(await page.getByTestId('top-bar').count(), 0, 'la navigation de l’Activity est masquée');
  await settle(page, 1200);
  assert.ok((await canvasColors(page)) > 40, 'la montagne du menu est dessinée');
  await page.screenshot({ path: `${OUT}/01-ecran-titre.png` });
  step('1. écran titre plein écran, sans la navigation de l’Activity');

  await page.getByTestId('menu-character').click();
  await page.getByTestId('ascension-character').waitFor();
  await page.getByTestId('character-givre').click();
  assert.equal(await page.getByTestId('character-givre').getAttribute('aria-pressed'), 'true');
  await settle(page);
  await page.screenshot({ path: `${OUT}/02-personnages.png` });
  await page.getByRole('button', { name: '← Menu' }).click();
  step('2. sélection du personnage');

  await page.getByTestId('menu-leaderboard').click();
  await page.getByTestId('ascension-leaderboard').waitFor();
  await page.getByText('Ton rang').waitFor();
  await settle(page);
  await page.screenshot({ path: `${OUT}/03-classement.png` });
  await page.getByRole('button', { name: /La Dent du Givre/ }).click();
  await page.getByText('Meilleurs temps').waitFor();
  await page.getByRole('button', { name: '← Menu' }).click();
  step('3. classement par montagne');

  await page.getByTestId('menu-options').click();
  await page.getByTestId('ascension-options').waitFor();
  await page.getByTestId('option-sound').click();
  assert.equal(await page.getByTestId('option-sound').getAttribute('aria-checked'), 'false');
  await settle(page);
  await page.screenshot({ path: `${OUT}/04-options.png` });
  await page.getByRole('button', { name: '← Menu' }).click();
  step('4. options (son, commandes)');

  await page.getByTestId('menu-solo').click();
  await page.getByTestId('course-meleze').waitFor();
  await settle(page);
  await page.screenshot({ path: `${OUT}/05-choix-montagne.png` });
  await page.getByTestId('course-meleze').click();
  const run = page.getByTestId('ascension-run');
  await run.waitFor();
  await page.waitForSelector('[data-testid="ascension-run"][data-phase="playing"]');
  await settle(page, 300);
  await page.screenshot({ path: `${OUT}/06-depart.png` });

  const start = await altitude(page);
  await page.keyboard.down('ArrowUp');
  await page.waitForTimeout(2500);
  await page.keyboard.up('ArrowUp');
  const climbed = await altitude(page);
  assert.ok(climbed > start + 20, `on grimpe au clavier (${start} → ${climbed} m)`);
  await page.screenshot({ path: `${OUT}/07-premieres-prises.png` });
  step(`5. course lancée, ↑ fait grimper de prise en prise (${start} → ${climbed} m)`);

  await page.keyboard.press('Escape');
  await page.getByTestId('ascension-pause').waitFor();
  await page.screenshot({ path: `${OUT}/08-pause.png` });
  await page.getByRole('button', { name: 'Abandonner' }).click();
  await page.getByTestId('ascension-title').waitFor();
  await page.getByTestId('menu-quit').click();
  await page.getByTestId('top-bar').waitFor();
  step('6. pause, abandon, puis Quitter ramène à l’Activity');
  await context.close();
}

async function autoplay(browser, problems) {
  const { context, page } = await open(browser, problems, `${GAME}&autoplay=12&course=meleze`);
  await page.waitForSelector('[data-testid="ascension-run"][data-phase="playing"]', { timeout: 30_000 });
  for (const [zone, file] of [
    ['rock', '09-palier-roche'],
    ['ice', '10-palier-glace'],
    ['summit', '11-arete-sommitale'],
  ]) {
    await page.waitForSelector(`[data-testid="ascension-run"][data-zone="${zone}"]`, { timeout: 90_000 });
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${OUT}/${file}.png` });
    step(`7. pilote automatique : palier ${zone}`);
  }
  await page.getByTestId('ascension-final-time').waitFor({ timeout: 90_000 });
  assert.match(await page.getByTestId('ascension-final-time').innerText(), /^\d+:\d{2}\.\d{2}$/);
  await settle(page, 800);
  await page.screenshot({ path: `${OUT}/12-sommet-fin.png` });
  step('8. sommet, drapeau et écran de fin (temps, record, rang)');
  await context.close();
}

async function mobile(browser, problems) {
  const { context, page } = await open(browser, problems, GAME, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await page.getByTestId('ascension-title').waitFor();
  await settle(page, 1000);
  await page.screenshot({ path: `${OUT}/m1-titre-mobile.png` });
  await page.getByTestId('menu-solo').tap();
  await page.getByTestId('course-ridge').tap();
  await page.waitForSelector('[data-testid="ascension-run"][data-phase="playing"]');
  await page.getByTestId('ascension-touch').waitFor();
  await settle(page, 300);
  await page.screenshot({ path: `${OUT}/m2-jeu-tactile.png` });

  const cdp = await context.newCDPSession(page);
  const touch = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 90, y, id: 1 }] });
  const start = await altitude(page);
  await touch('touchStart', 640);
  await touch('touchMove', 610);
  await touch('touchMove', 570);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${OUT}/m3-stick-tactile.png` });
  await touch('touchEnd');
  const climbed = await altitude(page);
  assert.ok(climbed > start + 20, `le stick tactile fait grimper (${start} → ${climbed} m)`);
  step(`9. mobile : menu, stick tactile qui fait grimper (${start} → ${climbed} m)`);

  const thumb = { x: 90, y: 640, id: 1 };
  const palm = { x: 160, y: 520, id: 2 };
  const idleStick = page.getByTestId('ascension-touch').getByText('bouger');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [thumb] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...thumb, y: 590 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...thumb, y: 590 }, palm] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...thumb, y: 590 }] });
  await page.waitForTimeout(300);
  assert.equal(await idleStick.count(), 0, 'un second doigt levé ne relâche pas le stick du pouce');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await idleStick.waitFor();
  step('10. mobile : un second doigt posé puis levé ne détourne pas le stick');
  await context.close();
}

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const problems = [];
try {
  await menus(browser, problems);
  await autoplay(browser, problems);
  await mobile(browser, problems);
} finally {
  await browser.close();
}
assert.deepEqual(problems, [], problems.join('\n'));
step('aucune erreur console ni chargement externe');
