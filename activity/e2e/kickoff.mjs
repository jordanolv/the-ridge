import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:5173';
const OUT = process.env.OUT ?? 'e2e-shots';
const ORIGIN = new URL(BASE).origin;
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

const tab = (page, name) => page.getByTestId('kickoff-section').getByRole('button', { name, exact: true });

async function settle(page) {
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
}

async function open(browser, problems, url, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...options });
  context.setDefaultTimeout(15_000);
  const page = await context.newPage();
  watch(page, problems);
  await page.goto(url);
  return { context, page };
}

async function canvasPainted(page) {
  return page.locator('[data-testid="kickoff-replay"] canvas').evaluate(canvas => {
    const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    const colors = new Set();
    for (let i = 0; i < data.length; i += 4 * 97) colors.add(`${data[i] >> 4}-${data[i + 1] >> 4}-${data[i + 2] >> 4}`);
    return colors.size;
  });
}

async function bracketAndReplay(browser, problems) {
  const { context, page } = await open(browser, problems, KICKOFF);
  await page.getByTestId('kickoff-title').waitFor();
  assert.match(await page.getByTestId('kickoff-title').innerText(), /Édition #1/);
  await page.getByTestId('kickoff-bracket').waitFor();

  const unseen = page.locator('[data-testid^="kickoff-match-"][data-state="unseen"]');
  assert.ok((await unseen.count()) > 0, 'des matchs restent à regarder');
  assert.ok((await page.getByText('Qualifié caché').count()) > 0, 'les qualifiés non vus sont masqués');
  const hiddenScores = await page.locator('[data-testid="kickoff-match-s0m3"] [data-slot] .tabular-nums').count();
  assert.equal(hiddenScores, 0, 'un match non vu ne montre pas son score');
  await page.getByTestId('kickoff-standings').waitFor();
  assert.ok((await page.getByText('Bilan 0-0').count()) > 0, 'le premier tour du Swiss est groupé par bilan');
  assert.ok((await page.getByText('Appariements cachés', { exact: false }).count()) > 0, 'les appariements qui dépendent de matchs non vus sont cachés');
  for (const section of ['kickoff-swiss', 'kickoff-upper', 'kickoff-lower', 'kickoff-final']) await page.getByTestId(section).waitFor();
  await settle(page);
  await page.screenshot({ path: `${OUT}/1-tableau-anti-spoiler.png`, fullPage: true });
  step('1. tableau : Swiss (bilans, appariements cachés) puis upper, lower et finale ; scores et qualifiés masqués');

  await page.getByTestId('kickoff-match-s0m3').click();
  await page.getByTestId('kickoff-replay').waitFor();
  await page.waitForTimeout(2500);
  assert.ok((await canvasPainted(page)) > 12, 'le terrain, les voitures et la balle sont dessinés');
  assert.ok((await page.getByTestId('kickoff-caster').locator('li').count()) > 0, 'le caster commente');
  await page.screenshot({ path: `${OUT}/2-replay-en-cours.png` });
  await page.getByRole('button', { name: '×4' }).click();
  assert.equal(await page.getByRole('button', { name: '×4' }).getAttribute('aria-pressed'), 'true');
  step('2. replay : terrain dessiné, commentaires, vitesse ×4');

  await page.getByRole('button', { name: 'Passer la manche' }).click();
  await page.getByTestId('kickoff-stats').first().waitFor();
  await page.screenshot({ path: `${OUT}/3-fiche-stats-manche.png` });
  await page.getByRole('button', { name: 'Révéler le résultat' }).click();
  await page.getByTestId('kickoff-winner').waitFor();
  assert.match(await page.getByTestId('kickoff-winner').innerText(), /remporte le match [23]–[0-2]/);
  await page.screenshot({ path: `${OUT}/4-resultat-match.png` });
  await page.getByRole('button', { name: 'Fermer le replay' }).click();
  await page.locator('[data-testid="kickoff-match-s0m3"][data-state="revealed"]').waitFor();
  step('3. passer, fiche stats, résultat révélé puis visible dans le tableau');

  await page.getByTestId('kickoff-spoiler-toggle').click();
  await page.waitForFunction(() => !document.querySelector('[data-testid^="kickoff-match-"][data-state="unseen"]'));
  for (const pool of ['Bilan 1-0', 'Bilan 0-1', 'Bilan 2-1', 'Bilan 2-2']) await page.getByText(pool, { exact: true }).first().waitFor();
  assert.equal(await page.getByText('Qualifié caché').count(), 0, 'plus rien de caché');
  assert.ok((await page.locator('[data-testid="kickoff-lower"] [data-testid^="kickoff-match-l0m"] [data-slot] .tabular-nums').count()) > 0, 'le lower bracket est joué');
  await settle(page);
  await page.screenshot({ path: `${OUT}/5-tableau-tout-visible.png`, fullPage: true });
  await page.getByTestId('kickoff-playoffs').screenshot({ path: `${OUT}/5b-playoffs-upper-lower.png` });
  step('4. anti-spoiler coupé : Swiss complet par bilans, upper et lower visibles');

  await tab(page, 'Classements').click();
  await page.getByTestId('kickoff-leaderboards').waitFor();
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
  await page.getByRole('button', { name: /^Raie/ }).click();
  await page.getByRole('button', { name: 'Carrosserie #f472b6' }).click();
  await page.getByTestId('kickoff-save').click();
  await page.getByRole('status').filter({ hasText: 'Pilote enregistré' }).waitFor();
  await settle(page);
  await page.screenshot({ path: `${OUT}/7-pilote.png`, fullPage: true });
  step('6. pilote : archétype 1 clic, budget de points tenu, voiture et couleurs');

  await context.close();
}

async function registration(browser, problems) {
  const { context, page } = await open(browser, problems, `${KICKOFF}#inscriptions`);
  await page.getByTestId('kickoff-title').waitFor();
  await page.getByTestId('kickoff-join').click();
  await page.getByText('✅ Tu es inscrit.').waitFor();
  assert.equal(await page.getByTestId('kickoff-registration').innerText(), 'Me désinscrire');
  await tab(page, 'Tableau').click();
  await page.getByText('Inscrits pour l’instant').waitFor();
  await page.getByTestId('kickoff-past-board').waitFor();
  await page.getByTestId('kickoff-bracket').waitFor();
  await settle(page);
  await page.screenshot({ path: `${OUT}/8-inscriptions.png`, fullPage: true });
  step('7. inscription en 1 clic pendant les inscriptions');

  await page.goto(`${BASE}/?view=home&v=2#inscriptions`);
  await page.getByTestId('kickoff-spotlight').waitFor();
  assert.match(await page.getByTestId('kickoff-spotlight').innerText(), /Kickoff 1v1/);
  await settle(page);
  await page.screenshot({ path: `${OUT}/9-accueil-mise-en-avant.png` });
  await page.getByTestId('kickoff-spotlight').click();
  await page.getByTestId('kickoff-section').waitFor();
  step('8. Accueil : mise en avant qui mène au sous-onglet');
  await context.close();
}

async function admin(browser, problems) {
  const { context, page } = await open(browser, problems, `${BASE}/?view=admin&as=admin&section=kickoff`);
  await page.getByTestId('kickoff-admin').waitFor();
  await page.getByText('Récurrence automatique').waitFor();
  assert.equal(await page.getByRole('checkbox', { name: 'Activée' }).isChecked(), false, 'récurrence désactivée par défaut');
  assert.match(await page.getByTestId('kickoff-admin-format').innerText(), /12 passages sur 6 jours/);
  await page.getByTestId('kickoff-admin-hours').getByRole('button', { name: '15 h', exact: true }).click();
  assert.match(await page.getByTestId('kickoff-admin-format').innerText(), /12 passages sur 4 jours/);
  await page.getByTestId('kickoff-admin-launch').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Lancer', exact: true }).click();
  await page.getByText('Édition #2 lancée.').waitFor();
  await page.getByText('Forcer l’étape suivante').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Forcer', exact: true }).click();
  await page.getByText('Swiss tiré, inscriptions closes.').waitFor();
  const schedule = await page.getByTestId('kickoff-admin-schedule').innerText();
  for (const name of ['Swiss · tour 1', 'Swiss · tour 5', 'Quarts upper', 'Finale lower', 'Grande finale', 'Reset éventuel']) assert.ok(schedule.includes(name), `calendrier : ${name}`);
  await settle(page);
  await page.screenshot({ path: `${OUT}/10-admin.png`, fullPage: true });
  step('9. admin : heures des passages, format Swiss + double élimination, calendrier après tirage');
  await context.close();
}

async function mobile(browser, problems) {
  const { context, page } = await open(browser, problems, KICKOFF, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.getByTestId('kickoff-bracket').waitFor();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(overflow <= 0, `débordement horizontal mobile : ${overflow}px`);
  await settle(page);
  await page.screenshot({ path: `${OUT}/11-tableau-mobile.png`, fullPage: true });
  await page.getByTestId('kickoff-match-s0m4').tap();
  await page.getByTestId('kickoff-replay').waitFor();
  await page.waitForTimeout(2000);
  await page.screenshot({ path: `${OUT}/12-replay-mobile.png` });
  step('10. mobile : tableau défilable sans débordement, replay lisible');
  await context.close();
}

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const problems = [];
try {
  await bracketAndReplay(browser, problems);
  await registration(browser, problems);
  await admin(browser, problems);
  await mobile(browser, problems);
  assert.deepEqual(problems, [], 'ni erreur, ni chargement externe');
  step('aucune erreur console, aucun chargement hors de l’origine');
} catch (error) {
  if (problems.length > 0) console.error('Erreurs relevées dans le navigateur :', problems);
  throw error;
} finally {
  await browser.close();
}
