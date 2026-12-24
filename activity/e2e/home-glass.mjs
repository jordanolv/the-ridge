import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:5173';
const OUT = process.env.OUT ?? 'e2e-shots';
const WIDTH = 1280;
const HEIGHT = 800;
const BACKGROUND = new URL('../../assets/cards/classique.svg', import.meta.url).pathname;

const step = (...args) => console.log('✔', ...args);

/**
 * Le défaut n'apparaît qu'à l'écran, quand le compositeur ne redessine qu'une partie de l'image :
 * `page.screenshot` force une image complète et le gomme. On capture donc l'écran X réel.
 */
function grabScreen(path) {
  execFileSync('sh', ['-c', 'xwd -root -silent | convert xwd:- "$0"', path]);
}

async function run(mode, args) {
  const dir = `${OUT}/${mode}`;
  mkdirSync(dir, { recursive: true });
  const browser = await chromium.launch({
    headless: false,
    args: ['--kiosk', `--window-size=${WIDTH},${HEIGHT}`, '--window-position=0,0', '--lang=fr-FR', '--disable-features=Translate,TranslateUI', ...args],
  });
  const context = await browser.newContext({ viewport: null, locale: 'fr-FR' });
  await context.route('**/api/activity/brand/background', route => route.fulfill({ path: BACKGROUND, contentType: 'image/svg+xml' }));
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', error => problems.push(String(error)));
  await page.goto(BASE);
  await page.getByTestId('top-bar').waitFor({ timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1500);

  const gpu = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'aucun WebGL';
  });
  console.log(`[${mode}] rendu : ${gpu}`);

  const sidebar = page.locator('aside nav button');
  const targets = [
    { name: '00-repos', point: { x: WIDTH - 5, y: HEIGHT - 5 } },
    ...(await Promise.all(
      [0, 1, 2, 3].map(async index => {
        const box = await sidebar.nth(index).boundingBox();
        return { name: `0${index + 1}-sidebar-${index}`, point: { x: box.x + box.width / 2, y: box.y + box.height / 2 } };
      }),
    )),
    { name: '05-banniere', locator: page.getByRole('button', { name: /Nouveautés/ }) },
    { name: '06-tuile-action', locator: page.locator('article').first() },
    { name: '07-milieu', point: { x: WIDTH / 2, y: HEIGHT / 2 } },
    { name: '08-bord-droit', point: { x: WIDTH - 40, y: HEIGHT / 3 } },
  ];

  for (const target of targets) {
    const box = target.locator && (await target.locator.boundingBox());
    if (target.locator && !box) {
      console.log(`[${mode}] ${target.name} absent de l'aperçu`);
      continue;
    }
    const point = target.point ?? { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await page.mouse.move(point.x, point.y, { steps: 6 });
    await page.waitForTimeout(450);
    grabScreen(`${dir}/${target.name}-ecran.png`);
    await page.screenshot({ path: `${dir}/${target.name}-page.png` });
    step(`[${mode}] souris en ${Math.round(point.x)},${Math.round(point.y)} (${target.name})`);
  }

  writeFileSync(`${dir}/renderer.txt`, gpu);
  await browser.close();
  assert.deepEqual(problems, [], 'aucune exception dans la page');
}

mkdirSync(OUT, { recursive: true });
await run('gpu', []);
await run('logiciel', ['--disable-gpu']);
step('captures écran et page enregistrées');
