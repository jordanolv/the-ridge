import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:5173';
const OUT = process.env.OUT ?? 'e2e-shots';
const ORIGIN = new URL(BASE).origin;
const PREVIEWS = ['refuge', 'patchnotes', 'jeux', 'champions', 'arene', 'arene-journee', 'bienvenue', 'reglement', 'roles', 'gaming', 'annonce-photos', 'daily', 'leaderboard', 'aide'];
const WITHOUT_BANNER = new Set(['arene-journee', 'aide']);
/** Illustration d'embed (image en bas de l'embed, format libre) plutôt que bannière DA 1200×360 en tête. */
const ILLUSTRATIONS = new Map([['annonce-photos', { size: [1344, 756], name: /^annonce-photos\.jpg$/ }]]);
const RUNS = [
  { name: 'admin-bureau', viewport: { width: 1440, height: 2600 }, devices: [{ id: 'desktop', label: 'Bureau' }, { id: 'mobile', label: 'Mobile' }] },
  { name: 'admin-telephone', viewport: { width: 430, height: 2600 }, devices: [{ id: 'mobile', label: 'Mobile' }] },
];

const step = (...args) => console.log('✔', ...args);

function watch(page, problems) {
  page.on('pageerror', error => problems.push(`exception : ${error}`));
  page.on('console', message => {
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) problems.push(`console : ${message.text()}`);
  });
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.origin !== ORIGIN) problems.push(`chargement externe : ${request.url()}`);
    if (url.pathname.startsWith('/api/activity/admin/discord-previews')) problems.push(`appel serveur en aperçu : ${request.url()}`);
  });
}

async function checkBanner(page, frame, id) {
  const banner = frame.locator('img[data-attachment]');
  await banner.first().waitFor();
  await page.waitForFunction(selector => {
    const image = document.querySelector(selector);
    return image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0;
  }, `[data-preview="${id}"] img[data-attachment]`);

  assert.equal(await banner.count(), 1, `${id} : une seule bannière`);
  const natural = await banner.evaluate(image => [image.naturalWidth, image.naturalHeight]);
  const illustration = ILLUSTRATIONS.get(id);
  if (illustration) {
    assert.deepEqual(natural, illustration.size, `${id} : illustration ${illustration.size.join('×')}`);
    assert.match(await banner.getAttribute('data-attachment'), illustration.name);
    return;
  }
  assert.deepEqual(natural, [1200, 360], `${id} : bannière 1200×360`);
  assert.match(await banner.getAttribute('data-attachment'), new RegExp(`^${id}-[0-9a-f]{10}\\.jpg$`));

  const [imageTop, blockTop] = await frame.evaluate(root => {
    const image = root.querySelector('img[data-attachment]').getBoundingClientRect();
    const block = root.querySelector('[data-message] [data-container], [data-message] [data-embed]').getBoundingClientRect();
    return [image.top, block.top];
  });
  assert.ok(imageTop - blockTop <= 20, `${id} : la bannière ouvre le message (${imageTop - blockTop}px)`);
}

async function checkPreview(page, id, device, run) {
  const frame = page.locator(`[data-preview="${id}"][data-device="${device.id}"]`);
  await frame.waitFor();
  if (WITHOUT_BANNER.has(id)) assert.equal(await frame.locator('img[data-attachment]').count(), 0, `${id} : aucune bannière`);
  else await checkBanner(page, frame, id);

  if (id === 'refuge') assert.equal(await frame.locator('[data-select]').innerText(), 'Accéder à un univers…', 'refuge : menu des univers sous les boutons');

  const overflow = await frame.evaluate(root => root.scrollWidth - root.clientWidth);
  assert.ok(overflow <= 1, `${id} (${device.id}) : rien ne déborde (${overflow}px)`);
  await frame.screenshot({ path: `${OUT}/${run.name}/${id}-${device.id}.png` });
}

async function run() {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const problems = [];
  try {
    for (const run of RUNS) {
      mkdirSync(`${OUT}/${run.name}`, { recursive: true });
      const context = await browser.newContext({ viewport: run.viewport, deviceScaleFactor: 1 });
      const page = await context.newPage();
      watch(page, problems);
      await page.goto(`${BASE}/?view=admin&as=admin&section=discord-previews`);
      await page.getByText('Rien n’est publié ni modifié sur Discord.').waitFor();
      const tabs = page.getByRole('tab');
      assert.equal(await tabs.count(), PREVIEWS.length);
      for (const device of run.devices) {
        await page.getByRole('button', { name: device.label, exact: true }).click();
        for (const [index, id] of PREVIEWS.entries()) {
          await tabs.nth(index).click();
          await checkPreview(page, id, device, run);
          step(run.name, device.id, id, WITHOUT_BANNER.has(id) ? 'sans bannière, capture prise' : 'bannière en tête, unique, capture prise');
        }
      }
      await context.close();
    }
  } finally {
    await browser.close();
  }
  assert.deepEqual(problems, []);
}

await run();
