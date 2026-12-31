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

const GRIP_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD'];

/** Les touches allumées sur les prises, exposées par la course pour qu'on puisse jouer à l'aveugle. */
const litKeys = async page => ((await page.getByTestId('ascension-run').getAttribute('data-keys')) ?? '').split(' ').filter(Boolean);

/** Frappe la touche de la prise la plus haute allumée, puis laisse le mouvement se faire. */
async function climb(page, seconds, press) {
  const until = Date.now() + seconds * 1000;
  let moves = 0;
  while (Date.now() < until) {
    const keys = await litKeys(page);
    const key = keys.find(k => k !== 'Space') ?? keys[0];
    if (key) {
      await press(key);
      moves++;
    }
    await page.waitForTimeout(260);
  }
  return moves;
}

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
  assert.equal(await page.getByTestId('character-givre').count(), 0);
  assert.equal(await page.getByTestId('character-aube').getAttribute('aria-pressed'), 'true');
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
  await page.getByTestId('option-keyboard').getByRole('button', { name: 'AZERTY' }).click();
  assert.equal(await page.getByTestId('option-keyboard').getByRole('button', { name: 'AZERTY' }).getAttribute('aria-pressed'), 'true');
  await settle(page);
  await page.screenshot({ path: `${OUT}/04-options.png` });
  await page.getByRole('button', { name: '← Menu' }).click();
  step('4. options (son, disposition AZERTY, commandes)');

  await page.getByTestId('menu-solo').click();
  await page.getByTestId('course-meleze').waitFor();
  await settle(page);
  await page.screenshot({ path: `${OUT}/05-choix-montagne.png` });
  await page.getByTestId('course-meleze').click();
  await page.getByTestId('ascension-tutorial').waitFor();
  await settle(page);
  await page.screenshot({ path: `${OUT}/06-tutoriel.png` });
  await page.getByTestId('ascension-tutorial-go').click();
  await page.waitForSelector('[data-testid="ascension-run"][data-phase="playing"]');
  await settle(page, 300);
  await page.screenshot({ path: `${OUT}/07-depart-touches.png` });
  step('5. tutoriel au premier départ, puis touches affichées sur les prises');

  const start = await altitude(page);
  const moves = await climb(page, 4, key => page.keyboard.press(key));
  const climbed = await altitude(page);
  assert.ok(moves >= 4 && climbed > start + 20, `on grimpe en frappant les touches affichées (${start} → ${climbed} m, ${moves} frappes)`);
  await page.screenshot({ path: `${OUT}/08-premieres-prises.png` });
  step(`6. la bonne touche fait grimper de prise en prise (${start} → ${climbed} m)`);

  await page.waitForFunction(() => document.querySelector('[data-testid="ascension-run"]')?.getAttribute('data-keys'));
  const lit = await litKeys(page);
  const wrong = GRIP_KEYS.find(key => !lit.includes(key));
  await page.keyboard.press(wrong);
  await page.getByTestId('ascension-combo').getByText(/^Glissade \+\d+\.\d{2} s$/).waitFor({ timeout: 2_000 });
  await page.getByTestId('ascension-penalty').getByText(/^glissades \+\d+\.\d{2} s$/).waitFor({ timeout: 2_000 });
  await page.screenshot({ path: `${OUT}/09-mauvaise-touche.png` });
  assert.ok((await altitude(page)) >= climbed, 'la glissade ne fait pas perdre de hauteur');
  step(`7. une mauvaise touche (${wrong}) fait glisser sans lâcher et ajoute une pénalité au chrono`);

  await page.keyboard.press('Escape');
  await page.getByTestId('ascension-pause').waitFor();
  await page.screenshot({ path: `${OUT}/10-pause.png` });
  await page.getByRole('button', { name: 'Abandonner' }).click();
  await page.getByTestId('ascension-title').waitFor();
  await page.getByTestId('menu-quit').click();
  await page.getByTestId('top-bar').waitFor({ state: 'attached' });
  step('8. pause, abandon, puis Quitter ramène à l’Activity');
  await context.close();
}

async function autoplay(browser, problems) {
  const { context, page } = await open(browser, problems, `${GAME}&autoplay=12&course=meleze`);
  await page.waitForSelector('[data-testid="ascension-run"][data-phase="playing"]', { timeout: 30_000 });
  for (const [zone, file] of [
    ['rock', '11-palier-roche'],
    ['ice', '12-palier-glace'],
    ['summit', '13-arete-sommitale'],
  ]) {
    await page.waitForSelector(`[data-testid="ascension-run"][data-zone="${zone}"]`, { timeout: 90_000 });
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${OUT}/${file}.png` });
    step(`9. pilote automatique : palier ${zone}`);
  }
  await page.getByTestId('ascension-final-time').waitFor({ timeout: 90_000 });
  assert.match(await page.getByTestId('ascension-final-time').innerText(), /^\d+:\d{2}\.\d{2}$/);
  await settle(page, 800);
  await page.getByTestId('ascension-bonus-detail').waitFor();
  await page.screenshot({ path: `${OUT}/14-sommet-fin.png` });
  step('10. sommet et écran de fin (temps, bonus des combos, glissades, rang)');
  await context.close();
}

async function mobile(browser, problems) {
  const { context, page } = await open(browser, problems, GAME, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await page.getByTestId('ascension-title').waitFor();
  await settle(page, 1000);
  await page.screenshot({ path: `${OUT}/m1-titre-mobile.png` });
  await page.getByTestId('menu-solo').tap();
  await page.getByTestId('course-ridge').tap();
  await page.getByTestId('ascension-tutorial').waitFor();
  await settle(page);
  await page.screenshot({ path: `${OUT}/m2-tutoriel-mobile.png` });
  await page.getByTestId('ascension-tutorial-go').tap();
  await page.waitForSelector('[data-testid="ascension-run"][data-phase="playing"]');
  await page.getByTestId('ascension-touch').waitFor();
  for (const key of [...GRIP_KEYS, 'Space']) await page.getByTestId(`ascension-touch-${key}`).waitFor();
  await settle(page, 300);
  await page.screenshot({ path: `${OUT}/m3-jeu-tactile.png` });

  const start = await altitude(page);
  const moves = await climb(page, 4, key => page.getByTestId(`ascension-touch-${key}`).tap());
  const climbed = await altitude(page);
  assert.ok(moves >= 4 && climbed > start + 20, `les boutons à l’écran font grimper (${start} → ${climbed} m, ${moves} frappes)`);
  await page.screenshot({ path: `${OUT}/m4-boutons-tactiles.png` });
  step(`11. mobile : tutoriel, boutons des touches qui font grimper (${start} → ${climbed} m)`);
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
