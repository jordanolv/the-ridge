import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:5173';
const OUT = process.env.OUT ?? 'e2e-shots';
const WIDTH = 1280;
const HEIGHT = 800;
const BACKGROUND = new URL('../../assets/cards/classique.svg', import.meta.url).pathname;
const VARIANTS = JSON.parse(process.env.VARIANTS ?? '{"actuel":""}');

const step = (...args) => console.log('✔', ...args);

/**
 * Le défaut n'apparaît qu'à l'écran, quand le compositeur ne redessine qu'une partie de l'image :
 * `page.screenshot` force une image complète et le gomme. On capture donc l'écran X réel.
 */
function grabScreen(path) {
  execFileSync('sh', ['-c', 'xwd -root -silent | convert xwd:- "$0"', path]);
}

/** Pixels qui diffèrent entre deux captures, dans un cadre donné (coordonnées écran). */
async function diff(page, a, b, frame) {
  const [left, right] = [a, b].map(path => `data:image/png;base64,${readFileSync(path).toString('base64')}`);
  return page.evaluate(
    async ({ left, right, frame }) => {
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
      for (let i = 0; i < p.length; i += 4) {
        if (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]) > 6) {
          count++;
          const x = (i / 4) % frame.width;
          minX = Math.min(minX, x);
          maxX = Math.max(maxX, x);
        }
      }
      return { count, from: frame.x + minX, to: frame.x + maxX };
    },
    { left, right, frame },
  );
}

async function scenario(browser, mode, name, css) {
  const dir = `${OUT}/${mode}/${name}`;
  mkdirSync(dir, { recursive: true });
  const context = await browser.newContext({ viewport: null, locale: 'fr-FR' });
  await context.route('**/api/activity/brand/background', route => route.fulfill({ path: BACKGROUND, contentType: 'image/svg+xml' }));
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', error => problems.push(String(error)));
  await page.goto(BASE);
  await page.getByTestId('top-bar').waitFor({ timeout: 20_000 });
  if (css) await page.addStyleTag({ content: css });
  await page.getByTestId('kickoff-spotlight').waitFor({ timeout: 20_000 }).catch(() => undefined);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1200);

  const toolbar = HEIGHT - (await page.evaluate(() => window.innerHeight));
  const banner = await page.getByRole('button', { name: /Nouveautés/ }).boundingBox();
  const cards = { x: Math.round(banner.x), y: Math.round(banner.y + toolbar), width: Math.round(banner.width), height: Math.round(HEIGHT - banner.y - toolbar - 10) };
  const center = box => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

  const sidebar = page.locator('aside nav button');
  const path = [];
  for (const index of [0, 1, 2, 3]) path.push({ name: `sidebar-${index}`, point: center(await sidebar.nth(index).boundingBox()) });
  path.push({ name: 'banniere', point: center(banner) });
  path.push({ name: 'tuile-action', point: center(await page.locator('article').first().boundingBox()) });
  path.push({ name: 'tuile-voisine', point: center(await page.locator('article').nth(1).boundingBox()) });
  path.push({ name: 'sidebar-retour', point: center(await sidebar.nth(2).boundingBox()) });
  path.push({ name: 'milieu', point: { x: WIDTH / 2, y: HEIGHT / 2 } });

  const seams = [];
  for (const [index, { name: spot, point }] of path.entries()) {
    await page.mouse.move(point.x, point.y, { steps: 6 });
    await page.waitForTimeout(450);
    const shot = `${dir}/${index}-${spot}`;
    grabScreen(`${shot}-ecran.png`);
    await page.screenshot({ path: `${shot}-page.png` });
    await page.waitForTimeout(150);
    grabScreen(`${shot}-reference.png`);
    const result = await diff(page, `${shot}-ecran.png`, `${shot}-reference.png`, cards);
    if (result.count > 50) seams.push(`${spot} : ${result.count} px (x ${result.from}–${result.to})`);
  }

  await context.close();
  assert.deepEqual(problems, [], 'aucune exception dans la page');
  console.log(`[${mode}] ${name} : ${seams.length ? `BANDE — ${seams.join(' ; ')}` : 'aucune bande'}`);
  return seams;
}

async function run(mode, args) {
  const browser = await chromium.launch({
    headless: false,
    args: [`--window-size=${WIDTH},${HEIGHT}`, '--window-position=0,0', '--lang=fr-FR', '--disable-features=Translate,TranslateUI', ...args],
  });
  const failures = {};
  for (const [name, css] of Object.entries(VARIANTS)) {
    const seams = await scenario(browser, mode, name, css);
    if (seams.length) failures[name] = seams;
  }
  await browser.close();
  return failures;
}

mkdirSync(OUT, { recursive: true });
const failures = { gpu: await run('gpu', []), logiciel: await run('logiciel', ['--disable-gpu']) };
if (process.env.VARIANTS) {
  console.log(JSON.stringify(failures, null, 2));
} else {
  assert.deepEqual(failures, { gpu: {}, logiciel: {} }, 'les cartes en verre restent sans bande quel que soit le survol');
  step('cartes en verre sans bande, souris sur la sidebar, la bannière, une tuile et le contenu');
}
