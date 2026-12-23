import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:5173';
const OUT = process.env.OUT ?? 'e2e-shots';
const ORIGIN = new URL(BASE).origin;
const PLAYER = `${BASE}/?view=tcg&as=admin`;
const WORKSHOP = `${BASE}/?view=admin&as=admin&section=tcg`;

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

const overflowOf = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

async function openAndReveal(page, shot) {
  await page.getByRole('button', { name: 'Ouvrir', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: /^Ouverture/ });
  await dialog.waitFor();
  await dialog.getByRole('button', { name: 'Retourner la carte' }).first().click();
  await dialog.getByRole('button', { name: /Tout révéler/ }).click();
  await dialog.getByRole('button', { name: 'Continuer' }).waitFor();
  assert.equal(await dialog.getByRole('button', { name: 'Retourner la carte' }).count(), 0, 'toutes les cartes retournées');
  assert.equal(await dialog.locator('.tcg-card').count(), 5, 'un booster contient 5 cartes');
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/${shot}`, fullPage: true });
  await dialog.getByRole('button', { name: 'Continuer' }).click();
  await dialog.waitFor({ state: 'detached' });
}

async function player(browser, problems) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  context.setDefaultTimeout(10_000);
  const page = await context.newPage();
  watch(page, problems);

  await page.goto(PLAYER);
  await page.getByText('Mes boosters').first().waitFor();
  await page.screenshot({ path: `${OUT}/b1-boutique.png`, fullPage: true });
  step('1. onglet Cartes : boosters possédés et boutique');

  await page.getByRole('button', { name: /^Acheter/ }).first().click();
  await page.getByRole('status').filter({ hasText: /ajouté/ }).waitFor();
  step('2. achat d’un booster en boutique');

  await openAndReveal(page, 'b2-revelation.png');
  step('3. ouverture : 5 cartes, révélation une par une puis tout d’un coup');

  await page.getByRole('button', { name: 'Récupérer' }).click();
  await page.getByRole('status').filter({ hasText: /de la semaine ajouté/ }).waitFor();
  await page.getByRole('button', { name: 'Déjà récupéré cette semaine' }).waitFor();
  step('3b. booster de la semaine récupéré une seule fois');

  await page.getByRole('button', { name: /^Recycler 4 doubles/ }).click();
  await page.getByRole('status').filter({ hasText: /4 doubles recyclés · \+9 fragments · 1 booster au choix/ }).waitFor();
  await page.getByRole('button', { name: 'Aucun double à recycler' }).waitFor();
  await page.getByText('1/20 fragments').waitFor();
  await page.screenshot({ path: `${OUT}/b2b-gains.png`, fullPage: true });
  step('3c. doubles recyclés en fragments, booster au choix à 20 fragments');

  await page.goto(`${PLAYER}&section=trades`);
  await page.getByText('Offres reçues').waitFor();
  await page.getByRole('button', { name: 'Accepter' }).first().click();
  await page.getByRole('status').filter({ hasText: /Échange conclu avec Emma/ }).waitFor();
  await page.screenshot({ path: `${OUT}/b2c-echanges.png`, fullPage: true });
  step('3d. échanges : offre reçue acceptée');

  await page.goto(`${PLAYER}&section=album&user=2`);
  await page.getByText('Album de Emma').waitFor();
  await page.getByRole('button', { name: /Proposer un échange/ }).click();
  const guetteur = page.getByRole('button', { name: /Le Guetteur.*dispo/ });
  await guetteur.nth(0).click();
  await guetteur.nth(1).click();
  await page.getByRole('button', { name: 'Proposer l’échange' }).click();
  await page.getByRole('status').filter({ hasText: /Offre envoyée à Emma/ }).waitFor();
  await page.screenshot({ path: `${OUT}/b2d-album.png`, fullPage: true });
  step('3e. album d’un membre : proposition d’échange carte pour carte');

  await context.close();
}

async function playerMobile(browser, problems) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  context.setDefaultTimeout(10_000);
  const page = await context.newPage();
  watch(page, problems);

  await page.goto(PLAYER);
  await page.getByText('Mes boosters').first().waitFor();
  const overflow = await overflowOf(page);
  assert.ok(overflow <= 0, `débordement horizontal mobile : ${overflow}px`);
  await page.screenshot({ path: `${OUT}/b3-boutique-mobile.png`, fullPage: true });
  await openAndReveal(page, 'b4-revelation-mobile.png');
  step('4. mobile : pas de débordement, ouverture complète');

  await context.close();
}

async function workshop(browser, problems) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  context.setDefaultTimeout(10_000);
  const page = await context.newPage();
  watch(page, problems);

  await page.goto(WORKSHOP);
  await page.getByText('Boosters et boutique').first().waitFor();
  await page.getByPlaceholder('Booster Première ascension').fill('Booster e2e');
  await page.getByTestId('tcg-booster-set').first().click();
  await page.getByText('1/80').first().waitFor();
  await page.getByRole('button', { name: 'Créer le booster' }).click();
  await page.getByText(/Booster e2e enregistré \(brouillon/).waitFor();
  await page.getByRole('button', { name: /Booster e2e/ }).waitFor();
  await page.getByText('Gains, boutique et échanges').first().waitFor();
  await page.getByText('Boosters et boutique').first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/b5-atelier-boosters.png`, fullPage: true });
  step('5. atelier : booster créé, chances affichées par emplacement');

  await context.close();
}

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const problems = [];
try {
  await player(browser, problems);
  await playerMobile(browser, problems);
  await workshop(browser, problems);
  assert.deepEqual(problems, [], 'ni erreur, ni chargement externe');
  step('aucune erreur console, aucun chargement hors de l’origine');
} finally {
  await browser.close();
}
