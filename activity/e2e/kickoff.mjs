import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:5173';
const OUT = process.env.OUT ?? 'e2e-shots';
const ORIGIN = new URL(BASE).origin;
const PREVIEW_TIMEOUT = 60_000;
const KICKOFF = `${BASE}/?view=rocket-league&section=kickoff`;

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

const tab = (page, name) => page.getByTestId('arena-section').getByRole('button', { name, exact: true });

async function settle(page) {
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
}

async function open(browser, problems, url, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...options });
  context.setDefaultTimeout(PREVIEW_TIMEOUT);
  const page = await context.newPage();
  watch(page, problems);
  await page.goto(url);
  return { context, page };
}

async function painted(page, testId) {
  const shot = await page.getByTestId(testId).screenshot();
  return page.evaluate(async source => {
    const image = new Image();
    image.src = `data:image/png;base64,${source}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const colors = new Set();
    for (let i = 0; i < data.length; i += 4 * 97) colors.add(`${data[i] >> 4}-${data[i + 1] >> 4}-${data[i + 2] >> 4}`);
    return colors.size;
  }, shot.toString('base64'));
}

const stage = page => page.getByTestId('kickoff-stage');
const button = (page, name) => page.getByRole('button', { name, exact: true });

async function drawingBuffer(page) {
  return page.getByTestId('kickoff-stage-canvas').evaluate(canvas => ({ width: canvas.width, height: canvas.height, quality: canvas.dataset.quality }));
}

async function assertCapped720(page, label) {
  const { width, height, quality } = await drawingBuffer(page);
  assert.ok(width > 0 && height > 0, `${label} : canvas 3D dimensionné`);
  assert.ok(Math.max(width, height) <= 1280 && Math.min(width, height) <= 720, `${label} : canvas 3D plafonné à 720p (${width}×${height})`);
  assert.equal(quality, 'eco', `${label} : rendu logiciel (SwiftShader) en qualité éco`);
  assert.equal(await stage(page).getAttribute('data-quality'), quality);
}

async function replay3d(page) {
  await page.locator('[data-testid="kickoff-stage"][data-renderer="3d"] canvas').waitFor();
  await page.waitForTimeout(2500);
  assert.ok((await painted(page, 'kickoff-stage')) > 12, 'le stade alpin, les voitures et la balle sont dessinés');
  await assertCapped720(page, 'bureau');
  assert.ok((await page.getByTestId('kickoff-caster').locator('li').count()) > 0, 'le caster commente');
  await page.screenshot({ path: `${OUT}/2-replay-3d-vue-large.png` });

  for (const [name, camera, shot] of [['Ballcam', 'ball', '2b-replay-3d-ballcam'], ['Carcam', 'car', '2c-replay-3d-carcam']]) {
    await button(page, name).click();
    assert.equal(await stage(page).getAttribute('data-camera'), camera);
    await page.waitForTimeout(1200);
    await stage(page).screenshot({ path: `${OUT}/${shot}.png` });
  }
  await page.getByRole('group', { name: 'Suivre' }).getByRole('button').last().click();
  await page.waitForTimeout(800);
  await button(page, 'Retransmission').click();
  assert.equal(await stage(page).getAttribute('data-camera'), 'broadcast');

  await page.getByRole('button', { name: '×4' }).click();
  assert.equal(await page.getByRole('button', { name: '×4' }).getAttribute('aria-pressed'), 'true');
  await page.locator('[data-testid="kickoff-stage"][data-slowmo="on"]').waitFor({ timeout: 60_000 });
  await page.waitForTimeout(500);
  await stage(page).screenshot({ path: `${OUT}/2d-replay-3d-but-ralenti.png` });
  await page.getByTestId('kickoff-caster-live').waitFor();
  await page.locator('[data-testid="kickoff-stage"][data-slowmo="off"]').waitFor({ timeout: 20_000 });

  await button(page, '2D').click();
  await page.locator('[data-testid="kickoff-stage"][data-renderer="2d"] canvas').waitFor();
  await page.waitForTimeout(600);
  assert.ok((await painted(page, 'kickoff-stage')) > 12, 'repli 2D dessiné');
  await stage(page).screenshot({ path: `${OUT}/2e-replay-2d.png` });
  await button(page, '3D').click();
  await page.locator('[data-testid="kickoff-stage"][data-renderer="3d"] canvas').waitFor();
  await page.waitForTimeout(800);

  await page.getByTestId('kickoff-stage-canvas').evaluate(canvas => (canvas.getContext('webgl2') ?? canvas.getContext('webgl'))?.getExtension('WEBGL_lose_context')?.loseContext());
  await page.locator('[data-testid="kickoff-stage"][data-renderer="2d"] canvas').waitFor();
  await page.getByText('Vue 3D indisponible sur cet appareil').waitFor();
  assert.ok(await button(page, '3D').isDisabled(), 'contexte WebGL perdu : repli 2D et 3D désactivée');
  assert.equal(await page.getByTestId('kickoff-stage-canvas').count(), 0, 'le canvas 3D est retiré');
}

async function filmedReplay(browser, problems) {
  const viewport = { width: 1280, height: 720 };
  const { context, page } = await open(browser, problems, KICKOFF, { viewport, recordVideo: { dir: `${OUT}/video`, size: viewport } });
  await page.getByTestId('arena-match-s0m3').click();
  await page.locator('[data-testid="kickoff-stage"][data-renderer="3d"] canvas').waitFor();
  for (let frame = 0; frame < 8; frame++) {
    await page.waitForTimeout(1000);
    await stage(page).screenshot({ path: `${OUT}/2f-replay-3d-sequence-${frame}.png` });
  }
  await button(page, 'Ballcam').click();
  await page.waitForTimeout(8000);
  await context.close();
  step('2bis. replay 3D filmé (e2e-shots/video) et séquence d’images en retransmission');
}

async function bracketAndReplay(browser, problems) {
  const { context, page } = await open(browser, problems, KICKOFF);
  await page.getByTestId('arena-title').waitFor();
  assert.match(await page.getByTestId('arena-title').innerText(), /Édition #1/);
  await page.getByTestId('arena-bracket').waitFor();

  const unseen = page.locator('[data-testid^="arena-match-"][data-state="unseen"]');
  assert.ok((await unseen.count()) > 0, 'des matchs restent à regarder');
  assert.ok((await page.getByText('Qualifié caché').count()) > 0, 'les qualifiés non vus sont masqués');
  const hiddenScores = await page.locator('[data-testid="arena-match-s0m3"] [data-slot] .tabular-nums').count();
  assert.equal(hiddenScores, 0, 'un match non vu ne montre pas son score');
  await page.getByTestId('arena-standings-swiss').waitFor();
  assert.ok((await page.getByText('Bilan 0-0').count()) > 0, 'le premier tour du Swiss est groupé par bilan');
  assert.ok((await page.getByText('Appariements cachés', { exact: false }).count()) > 0, 'les appariements qui dépendent de matchs non vus sont cachés');
  for (const section of ['arena-section-swiss', 'arena-section-upper', 'arena-section-lower', 'arena-section-final']) await page.getByTestId(section).waitFor();
  await settle(page);
  await page.screenshot({ path: `${OUT}/1-tableau-anti-spoiler.png`, fullPage: true });
  step('1. tableau : Swiss (bilans, appariements cachés) puis upper, lower et finale ; scores et qualifiés masqués');

  await page.getByTestId('arena-match-s0m3').click();
  await page.getByTestId('kickoff-replay').waitFor();
  await replay3d(page);
  step('2. replay 3D alpin : stade dessiné, canvas ≤ 720p, caméras retransmission/ballcam/carcam, ralenti sur but, caster, repli 2D');

  await page.getByRole('button', { name: 'Passer la manche' }).click();
  await page.getByTestId('arena-stats').first().waitFor();
  await page.screenshot({ path: `${OUT}/3-fiche-stats-manche.png` });
  await page.getByRole('button', { name: 'Révéler le résultat' }).click();
  await page.getByTestId('arena-winner').waitFor();
  assert.match(await page.getByTestId('arena-winner').innerText(), /remporte le match [23]–[0-2]/);
  await page.screenshot({ path: `${OUT}/4-resultat-match.png` });
  await page.getByRole('button', { name: 'Fermer le replay' }).click();
  await page.locator('[data-testid="arena-match-s0m3"][data-state="revealed"]').waitFor();
  step('3. passer, fiche stats, résultat révélé puis visible dans le tableau');

  await page.getByTestId('arena-spoiler-toggle').click();
  await page.waitForFunction(() => !document.querySelector('[data-testid^="arena-match-"][data-state="unseen"]'));
  for (const pool of ['Bilan 1-0', 'Bilan 0-1', 'Bilan 2-1', 'Bilan 2-2']) await page.getByText(pool, { exact: true }).first().waitFor();
  assert.equal(await page.getByText('Qualifié caché').count(), 0, 'plus rien de caché');
  assert.ok((await page.locator('[data-testid="arena-section-lower"] [data-testid^="arena-match-l0m"] [data-slot] .tabular-nums').count()) > 0, 'le lower bracket est joué');
  await settle(page);
  await page.screenshot({ path: `${OUT}/5-tableau-tout-visible.png`, fullPage: true });
  await page.getByTestId('arena-phase-1').screenshot({ path: `${OUT}/5b-playoffs-upper-lower.png` });
  step('4. anti-spoiler coupé : Swiss complet par bilans, upper et lower visibles');

  await tab(page, 'Classements').click();
  await page.getByTestId('arena-leaderboards').waitFor();
  for (const title of ['Meilleur buteur', 'Roi des démos', 'Muraille', 'Hall of Fame']) await page.getByText(title).first().waitFor();
  await settle(page);
  await page.screenshot({ path: `${OUT}/6-classements.png`, fullPage: true });
  step('5. classements : podium, buteurs, démos, arrêts, Hall of Fame');

  await tab(page, 'Mon pilote').click();
  await page.getByRole('button', { name: /Démolisseur/ }).click();
  assert.match(await page.getByTestId('kickoff-budget').innerText(), /^0 pt/);
  await page.getByRole('button', { name: 'Ajouter un point en Tir' }).isDisabled().then(disabled => assert.ok(disabled, 'budget épuisé : + bloqué'));
  await page.getByRole('button', { name: 'Retirer un point en Bump / Démo' }).click();
  assert.match(await page.getByTestId('kickoff-budget').innerText(), /^1 pt/);
  assert.ok(await page.getByTestId('kickoff-save').isDisabled(), 'pas d’enregistrement hors budget');
  await page.getByRole('button', { name: 'Ajouter un point en Vitesse / Kickoff' }).click();
  await page.getByRole('button', { name: /^Fennec \(Gabarit Octane\)/ }).click();
  assert.match(await page.getByTestId('kickoff-hitbox').innerText(), /Gabarit Octane/);
  await page.getByRole('button', { name: /^Dominus/ }).click();
  assert.match(await page.getByTestId('kickoff-hitbox').innerText(), /Gabarit Dominus : \+0,5 Tir/);
  await page.getByRole('button', { name: /^Fennec/ }).click();
  await page.getByTestId('kickoff-decals').getByRole('button', { name: 'Flammes' }).click();
  await page.getByRole('button', { name: 'Carrosserie #f472b6' }).click();
  await page.getByTestId('kickoff-car-preview').locator('canvas').waitFor();
  await page.waitForTimeout(800);
  await page.getByTestId('kickoff-car-preview').screenshot({ path: `${OUT}/7b-apercu-fennec-3d.png` });
  await page.getByTestId('kickoff-save').click();
  await page.getByRole('status').filter({ hasText: 'Pilote enregistré' }).waitFor();
  await settle(page);
  await page.screenshot({ path: `${OUT}/7-pilote.png`, fullPage: true });
  step('6. pilote : archétype 1 clic, budget tenu, Fennec (gabarit Octane), décor flammes, aperçu 3D');

  await context.close();
}

async function registration(browser, problems) {
  const { context, page } = await open(browser, problems, `${KICKOFF}#inscriptions`);
  await page.getByTestId('arena-title').waitFor();
  await page.getByTestId('kickoff-join').click();
  await page.getByText('✅ Tu es inscrit.').waitFor();
  assert.equal(await page.getByTestId('arena-registration').innerText(), 'Me désinscrire');
  await tab(page, 'Tableau').click();
  await page.getByText('Inscrits pour l’instant').waitFor();
  await page.getByTestId('arena-past-board').waitFor();
  await page.getByTestId('arena-bracket').waitFor();
  await settle(page);
  await page.screenshot({ path: `${OUT}/8-inscriptions.png`, fullPage: true });
  step('7. inscription en 1 clic pendant les inscriptions');

  await page.goto(`${BASE}/?view=home&v=2#inscriptions`);
  await page.getByTestId('arena-spotlight-rocket-league').waitFor();
  assert.match(await page.getByTestId('arena-spotlight-rocket-league').innerText(), /Arène Rocket League/);
  await settle(page);
  await page.screenshot({ path: `${OUT}/9-accueil-mise-en-avant.png` });
  await page.getByTestId('arena-spotlight-rocket-league').click();
  await page.getByTestId('arena-section').waitFor();
  step('8. Accueil : mise en avant qui mène au sous-onglet');
  await context.close();
}

async function admin(browser, problems) {
  const { context, page } = await open(browser, problems, `${BASE}/?view=admin&as=admin&section=arena`);
  await page.getByTestId('arena-admin').waitFor();
  await page.getByTestId('arena-admin-discipline-rocket-league').waitFor();
  await page.getByText('Récurrence automatique').waitFor();
  assert.equal(await page.getByRole('checkbox', { name: 'Activée' }).isChecked(), false, 'récurrence désactivée par défaut');
  assert.match(await page.getByTestId('arena-admin-format').innerText(), /12 passages sur 6 jours/);
  await page.getByTestId('arena-admin-hours').getByRole('button', { name: '15 h', exact: true }).click();
  assert.match(await page.getByTestId('arena-admin-format').innerText(), /12 passages sur 4 jours/);
  await page.getByTestId('arena-admin-launch').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Lancer', exact: true }).click();
  await page.getByText('Édition #2 lancée.').waitFor();
  await page.getByText('Forcer l’étape suivante').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Forcer', exact: true }).click();
  await page.getByText('Tirage fait, inscriptions closes.').waitFor();
  const schedule = await page.getByTestId('arena-admin-schedule').innerText();
  for (const name of ['Swiss · tour 1', 'Swiss · tour 5', 'Quarts upper', 'Finale lower', 'Grande finale', 'Reset éventuel']) assert.ok(schedule.includes(name), `calendrier : ${name}`);
  await settle(page);
  await page.screenshot({ path: `${OUT}/10-admin.png`, fullPage: true });
  step('9. admin : heures des passages, format Swiss + double élimination, calendrier après tirage');
  await context.close();
}

async function mobile(browser, problems) {
  const { context, page } = await open(browser, problems, KICKOFF, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.getByTestId('arena-bracket').waitFor();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(overflow <= 0, `débordement horizontal mobile : ${overflow}px`);
  await settle(page);
  await page.screenshot({ path: `${OUT}/11-tableau-mobile.png`, fullPage: true });
  await page.getByTestId('arena-match-s0m4').tap();
  await page.locator('[data-testid="kickoff-stage"][data-renderer="3d"] canvas').waitFor();
  await page.waitForTimeout(2500);
  assert.ok((await painted(page, 'kickoff-stage')) > 12, 'replay 3D dessiné sur mobile');
  await assertCapped720(page, 'mobile');
  const replayOverflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(replayOverflow <= 0, `débordement horizontal du replay mobile : ${replayOverflow}px`);
  await page.screenshot({ path: `${OUT}/12-replay-3d-mobile.png` });
  await button(page, 'Ballcam').tap();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}/12b-replay-3d-mobile-ballcam.png` });
  step('10. mobile : tableau défilable sans débordement, replay 3D lisible');
  await context.close();
}

async function withoutWebGL(browser, problems) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  context.setDefaultTimeout(PREVIEW_TIMEOUT);
  await context.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      return type === 'webgl' || type === 'webgl2' || type === 'experimental-webgl' ? null : original.call(this, type, ...rest);
    };
  });
  const page = await context.newPage();
  watch(page, problems);
  await page.goto(KICKOFF);
  await page.getByTestId('arena-bracket').waitFor();
  await page.locator('[data-testid^="arena-match-"][data-state="unseen"]').first().click();
  await page.locator('[data-testid="kickoff-stage"][data-renderer="2d"] canvas').waitFor();
  await page.waitForTimeout(1500);
  assert.ok(await button(page, '3D').isDisabled(), 'sans WebGL, la 3D est désactivée');
  assert.ok((await painted(page, 'kickoff-stage')) > 12, 'le repli 2D est dessiné');
  await page.getByText('Vue 3D indisponible sur cet appareil').waitFor();
  await page.screenshot({ path: `${OUT}/13-sans-webgl-repli-2d.png` });
  step('11. sans WebGL : repli 2D automatique');
  await context.close();
}

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
try {
  await bracketAndReplay(browser, problems);
  await filmedReplay(browser, problems);
  await registration(browser, problems);
  await admin(browser, problems);
  await mobile(browser, problems);
  await withoutWebGL(browser, problems);
  assert.deepEqual(problems, [], 'ni erreur, ni chargement externe');
  step('aucune erreur console, aucun chargement hors de l’origine');
} catch (error) {
  if (problems.length > 0) console.error('Erreurs relevées dans le navigateur :', problems);
  throw error;
} finally {
  await browser.close();
}
