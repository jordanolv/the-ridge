import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:5173';
const OUT = process.env.OUT ?? 'e2e-shots';
const WIDTH = 1280;
const HEIGHT = 800;
const PAGES = [
  { name: 'accueil', query: '' },
  { name: 'stats', query: '?view=stats' },
  { name: 'boutique', query: '?view=shop' },
  { name: 'boutique-bas', query: '?view=shop', scrollToEnd: true, hover: /^Acheter/ },
  { name: 'classements', query: '?view=leaderboards' },
];

const step = (...args) => console.log('✔', ...args);

/**
 * Le défaut n'apparaît qu'à l'écran, quand le compositeur ne redessine qu'une partie de l'image :
 * `page.screenshot` force une image complète et le gomme. On capture donc l'écran X réel.
 */
function grabScreen(path) {
  execFileSync('sh', ['-c', 'xwd -root -silent | convert xwd:- "$0"', path]);
}

/** Pixels qui diffèrent entre deux captures, dans un cadre donné, hors zones masquées (coordonnées écran). */
async function diff(page, a, b, frame, masks) {
  const [left, right] = [a, b].map(path => `data:image/png;base64,${readFileSync(path).toString('base64')}`);
  return page.evaluate(
    async ({ left, right, frame, masks }) => {
      const pixels = async src => {
        const image = new Image();
        image.src = src;
        await image.decode();
        const canvas = new OffscreenCanvas(frame.width, frame.height);
        const context = canvas.getContext('2d');
        context.drawImage(image, -frame.x, -frame.y);
        return context.getImageData(0, 0, frame.width, frame.height).data;
      };
      const [p, q] = await Promise.all([pixels(left), pixels(right)]);
      let count = 0;
      let minX = Infinity;
      let maxX = -Infinity;
      const masked = (x, y) => masks.some(m => x >= m.x && x < m.x + m.width && y >= m.y && y < m.y + m.height);
      for (let i = 0; i < p.length; i += 4) {
        if (masked(frame.x + (i / 4) % frame.width, frame.y + Math.floor(i / 4 / frame.width))) continue;
        if (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]) > 6) {
          count++;
          const x = (i / 4) % frame.width;
          minX = Math.min(minX, x);
          maxX = Math.max(maxX, x);
        }
      }
      return { count, from: frame.x + minX, to: frame.x + maxX };
    },
    { left, right, frame, masks },
  );
}

/** Les aperçus animés (skins d'Ascension) changent d'une capture à l'autre : ce n'est pas une bande. */
async function animatedCanvases(page, toolbar) {
  const boxes = await page.locator('main canvas').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON()));
  return boxes.map(box => ({ x: Math.floor(box.x), y: Math.floor(box.y + toolbar), width: Math.ceil(box.width) + 1, height: Math.ceil(box.height) + 1 }));
}

/**
 * Une carte qui entre (chargement asynchrone, comme la mise en avant de l'Arène) est composée dans son propre calque
 * le temps de l'animation : son texte change d'anticrénelage à la fin, ce qui n'est pas une bande.
 */
async function entranceAnimationsDone(page) {
  await page.waitForFunction(
    () => document.getAnimations().every(animation => animation.playState !== 'running' || animation.effect?.getComputedTiming().endTime === Infinity),
    null,
    { timeout: 20_000 },
  );
}

const center = box => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

/** Les cartes en verre du contenu, sous la barre du haut (sa pastille animée bougerait d'une capture à l'autre). */
async function cardsFrame(page, toolbar) {
  const main = await page.locator('main').boundingBox();
  const top = await page.locator('main .glass').first().boundingBox();
  const y = Math.round(Math.max(top.y, 8) + toolbar);
  return { x: Math.round(main.x), y, width: Math.round(main.width - 24), height: HEIGHT - 10 - y };
}

async function scenario(browser, mode, { name, query, scrollToEnd = false, hover }) {
  const dir = `${OUT}/${mode}/${name}`;
  mkdirSync(dir, { recursive: true });
  const context = await browser.newContext({ viewport: null, locale: 'fr-FR' });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', error => problems.push(String(error)));
  await page.goto(`${BASE}/${query}`);
  await page.getByTestId('top-bar').waitFor({ state: 'attached', timeout: 20_000 });
  await page.locator('main .glass').first().waitFor({ timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready);
  await entranceAnimationsDone(page);
  await page.waitForTimeout(1500);
  if (scrollToEnd) {
    const main = await page.locator('main').boundingBox();
    await page.mouse.move(main.x + main.width / 2, main.y + 200);
    await page.mouse.wheel(0, 20_000);
    await page.waitForTimeout(800);
  }

  const toolbar = HEIGHT - (await page.evaluate(() => window.innerHeight));
  const frame = await cardsFrame(page, toolbar);
  const masks = await animatedCanvases(page, toolbar);
  const sidebar = page.locator('aside nav button');
  const path = [];
  for (const index of [0, 1, 2, 3]) path.push({ spot: `sidebar-${index}`, point: center(await sidebar.nth(index).boundingBox()) });
  for (const [index, tile] of (await page.locator('main article').all()).slice(0, 2).entries()) {
    const box = await tile.boundingBox();
    if (box && box.y > 0 && box.y + box.height < HEIGHT - toolbar) path.push({ spot: `tuile-${index}`, point: center(box) });
  }
  if (hover) {
    const viewport = HEIGHT - toolbar;
    for (const [index, button] of (await page.getByRole('button', { name: hover }).all()).entries()) {
      const box = await button.boundingBox();
      if (box && box.y > 0 && box.y + box.height < viewport) path.push({ spot: `bouton-${index}`, point: center(box) });
    }
    path.push({ spot: 'bas-fenetre', point: { x: frame.x + frame.width / 2, y: viewport - 2 } });
  }
  path.push({ spot: 'sidebar-retour', point: center(await sidebar.nth(2).boundingBox()) });
  path.push({ spot: 'contenu', point: { x: frame.x + frame.width / 2, y: HEIGHT / 2 } });

  const seams = [];
  for (const [index, { spot, point }] of path.entries()) {
    await page.mouse.move(point.x, point.y, { steps: 6 });
    await page.waitForTimeout(450);
    await entranceAnimationsDone(page);
    const shot = `${dir}/${index}-${spot}`;
    grabScreen(`${shot}-ecran.png`);
    await page.screenshot({ path: `${shot}-page.png` });
    await page.waitForTimeout(150);
    grabScreen(`${shot}-reference.png`);
    const result = await diff(page, `${shot}-ecran.png`, `${shot}-reference.png`, frame, masks);
    if (result.count > 50) seams.push(`${spot} : ${result.count} px (x ${result.from}–${result.to})`);
  }

  await context.close();
  assert.deepEqual(problems, [], `${name} : aucune exception dans la page`);
  console.log(`[${mode}] ${name} : ${seams.length ? `bande — ${seams.join(' ; ')}` : 'aucune bande'}`);
  return seams;
}

async function run(mode, args) {
  const browser = await chromium.launch({
    headless: false,
    args: [`--window-size=${WIDTH},${HEIGHT}`, '--window-position=0,0', '--lang=fr-FR', '--disable-features=Translate,TranslateUI', ...args],
  });
  const failures = {};
  for (const target of PAGES) {
    const seams = await scenario(browser, mode, target);
    if (seams.length) failures[target.name] = seams;
  }
  await browser.close();
  return failures;
}

mkdirSync(OUT, { recursive: true });
const failures = { gpu: await run('gpu', []), logiciel: await run('logiciel', ['--disable-gpu']) };
assert.deepEqual(failures, { gpu: {}, logiciel: {} }, 'les cartes en verre restent sans bande quel que soit le survol');
step('cartes en verre sans bande sur Accueil, Stats, Boutique et Classements, souris sur la sidebar, les tuiles et le contenu');
step('boutique défilée jusqu’en bas : survol des boutons Acheter et du bas de la fenêtre sans bande');
