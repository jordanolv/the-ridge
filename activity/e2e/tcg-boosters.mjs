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

async function shopRefusals(browser, problems) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  context.setDefaultTimeout(10_000);
  const page = await context.newPage();
  watch(page, problems);

  await page.goto(PLAYER);
  await page.getByText('Mes boosters').first().waitFor();
  const gala = page.getByRole('button', { name: /^Acheter · 60/ });
  await gala.click();
  await page.getByRole('status').filter({ hasText: /Booster de gala ajouté/ }).waitFor();
  await gala.click();
  await page.getByRole('status').filter({ hasText: /Booster de gala ajouté/ }).waitFor();
  await page.getByText(/Il te manque 5 .* pour ce booster \(solde : 20/).waitFor();
  await page.getByText(/Il te manque 40 .* pour ce booster/).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Solde insuffisant' }).count(), 2, 'les deux boutons disent pourquoi ils sont grisés');
  await page.getByText(/Il te manque 5/).scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/c0-solde-insuffisant.png`, fullPage: true });
  step('6. boutique : solde insuffisant expliqué sur chaque booster');

  await context.close();
}

const focusedLabel = page => page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent?.trim() ?? '');

const albumCard = (page, title) => page.getByTestId('tcg-album-card').filter({ has: page.getByRole('img', { name: new RegExp(`^${title},`) }) });

async function assertBeside(page, card, menu, viewport) {
  const [cardBox, menuBox] = [await card.boundingBox(), await menu.boundingBox()];
  const apart =
    menuBox.x >= cardBox.x + cardBox.width || menuBox.x + menuBox.width <= cardBox.x || menuBox.y >= cardBox.y + cardBox.height || menuBox.y + menuBox.height <= cardBox.y;
  assert.ok(apart, `le menu masque la carte : carte ${JSON.stringify(cardBox)}, menu ${JSON.stringify(menuBox)}`);
  assert.ok(menuBox.x >= 0 && menuBox.y >= 0 && menuBox.x + menuBox.width <= viewport.width && menuBox.y + menuBox.height <= viewport.height, 'le menu reste à l’écran');
}

async function collection(browser, problems) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  context.setDefaultTimeout(10_000);
  const page = await context.newPage();
  watch(page, problems);

  await page.goto(`${PLAYER}&section=album`);
  await page.getByText('Mon album').waitFor();
  await page.getByRole('tab', { name: /Échanges.*1 offre en attente/ }).waitFor();
  step('7. onglet Échanges : badge des offres reçues');

  await page.getByText('Clic gauche : inspecter · Clic droit : actions').waitFor();
  const feu = albumCard(page, 'Le Feu de camp');
  await page.evaluate(() => document.addEventListener('contextmenu', event => (window.nativeMenuShown = !event.defaultPrevented)));
  await feu.click({ button: 'right' });
  const menu = page.getByRole('menu', { name: 'Actions pour Le Feu de camp' });
  await menu.waitFor();
  assert.equal(await page.evaluate(() => window.nativeMenuShown), false, 'le menu du navigateur ne s’ouvre pas');
  assert.equal(await menu.getAttribute('data-side'), 'right', 'le menu s’ouvre à droite de la carte');
  await assertBeside(page, feu, menu, { width: 1440, height: 1000 });
  await page.screenshot({ path: `${OUT}/c1-menu-carte.png` });
  assert.equal(await focusedLabel(page), 'Inspecter', 'le focus entre dans le menu');
  await page.keyboard.press('ArrowDown');
  assert.match(await focusedLabel(page), /Recycler/, 'flèche bas : entrée suivante');
  await page.keyboard.press('End');
  assert.match(await focusedLabel(page), /Sélectionner/, 'Fin : dernière entrée');
  await page.keyboard.press('Escape');
  await menu.waitFor({ state: 'detached' });
  assert.equal(await focusedLabel(page), 'Le Feu de camp, ×3', 'Échap rend le focus à la carte');
  await feu.click({ button: 'right' });
  await menu.waitFor();
  await page.getByText('Mon album').click();
  await menu.waitFor({ state: 'detached' });
  step('8. clic droit : menu à côté de la carte, clavier, fermeture à Échap et au clic dehors');

  await feu.click();
  const inspector = page.getByRole('dialog', { name: 'Inspecter Le Feu de camp' });
  await inspector.waitFor();
  await inspector.getByText('Possédée').waitFor();
  await inspector.getByText('×3').waitFor();
  assert.equal(await focusedLabel(page), 'Fermer', 'le focus entre dans l’inspection');
  for (let press = 0; press < 4; press++) await page.keyboard.press('Tab');
  assert.ok(await inspector.evaluate(dialog => dialog.contains(document.activeElement)), 'Tab reste dans l’inspection');
  assert.equal(await page.evaluate(() => document.querySelector('main').style.overflow), 'hidden', 'la page derrière ne défile plus');
  const surface = await page.getByTestId('tcg-inspector-surface').boundingBox();
  const stage = page.getByTestId('tcg-inspector-stage');
  const target = { x: surface.x + surface.width * 0.9, y: surface.y + surface.height * 0.15 };
  const tilts = [];
  for (const steps of [6, 2]) {
    await page.mouse.move(surface.x + surface.width * 0.5, surface.y + surface.height * 0.5);
    await page.mouse.move(target.x, target.y, { steps });
    tilts.push(await stage.evaluate(element => element.style.transform));
  }
  const rotateY = Number(/rotateY\((-?[\d.]+)deg\)/.exec(tilts[0])[1]);
  const expected = ((target.x - surface.x) / surface.width - 0.5) * 32;
  assert.ok(Math.abs(rotateY - expected) < 0.05, `inclinaison mesurée sur le cadre fixe : ${rotateY} au lieu de ${expected}`);
  assert.equal(tilts[1], tilts[0], 'même point, même inclinaison, quel que soit le chemin');
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${OUT}/c2-inspecter.png` });
  await page.keyboard.press('Escape');
  await inspector.waitFor({ state: 'detached' });
  assert.equal(await focusedLabel(page), 'Le Feu de camp, ×3', 'fermer l’inspection rend le focus à la carte');
  assert.equal(await page.evaluate(() => document.querySelector('main').style.overflow), '', 'la page défile de nouveau');
  step('8b. inspection : focus retenu, page figée, inclinaison stable sous le pointeur');

  await albumCard(page, 'Le Feu de camp').click({ button: 'right' });
  await page.getByRole('menu').getByRole('menuitem', { name: /Recycler/ }).click();
  const confirm = page.getByRole('alertdialog', { name: 'Confirmer le recyclage' });
  await confirm.getByText(/\+2 🧩 fragments/).waitFor();
  assert.equal(await focusedLabel(page), 'Annuler', 'la confirmation prend le focus sur Annuler');
  await confirm.getByRole('button', { name: 'Confirmer le recyclage' }).click();
  await page.getByRole('status').filter({ hasText: /2 doubles recyclés · \+2 fragments/ }).waitFor();
  await page.getByRole('button', { name: 'Le Feu de camp', exact: true }).waitFor();
  step('9. recyclage d’une carte : confirmation avec les fragments gagnés');

  await albumCard(page, 'Le Feu de camp').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Échanger' }).click();
  await page.getByRole('button', { name: 'Membre affiché : Choisis un membre' }).click();
  await page.getByRole('option', { name: /Emma/ }).click();
  await page.getByRole('button', { name: 'Retirer Le Feu de camp' }).waitFor();
  await albumCard(page, 'La Pause café').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Échanger' }).click();
  await page.getByRole('button', { name: 'Membre affiché : Choisis un membre' }).click();
  await page.getByRole('option', { name: /Emma/ }).click();
  await page.getByRole('button', { name: 'Retirer La Pause café' }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Retirer Le Feu de camp' }).count(), 0, 'le second « Échanger » repart de zéro');
  await page.getByRole('button', { name: 'Fermer', exact: true }).click();
  await page.getByText('Échange avec Emma').waitFor({ state: 'detached' });
  step('9b. un second « Échanger » rouvre le compositeur avec la nouvelle carte');

  await albumCard(page, 'Nuit des aurores').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Sélectionner' }).click();
  await albumCard(page, 'Le Guetteur').click();
  const bar = page.getByRole('toolbar', { name: 'Cartes sélectionnées' });
  await bar.getByText('2 cartes sélectionnées').waitFor();
  await bar.getByRole('button', { name: /Recycler 1 double · \+8 🧩/ }).waitFor();
  await albumCard(page, 'Le Guetteur').click({ button: 'right' });
  const selectionMenu = page.getByRole('menu', { name: 'Actions pour Le Guetteur' });
  await selectionMenu.getByRole('menuitem', { name: 'Retirer de la sélection' }).waitFor();
  assert.equal(await selectionMenu.getByRole('menuitem', { name: /Recycler|Échanger/ }).count(), 0, 'en sélection, le menu ne propose pas d’action sur une seule carte');
  await page.keyboard.press('Escape');
  await selectionMenu.waitFor({ state: 'detached' });
  await bar.getByText('2 cartes sélectionnées').waitFor();
  await page.screenshot({ path: `${OUT}/c3-selection.png` });
  await bar.getByRole('button', { name: 'Proposer un échange' }).click();
  await page.getByRole('button', { name: 'Membre affiché : Choisis un membre' }).click();
  await page.getByRole('option', { name: /Emma/ }).click();
  await page.getByText('Échange avec Emma').waitFor();
  await page.getByRole('button', { name: /Le Sommet.*dispo/ }).click();
  await page.getByRole('button', { name: /Le Guetteur.*dispo/ }).nth(1).click();
  await page.locator('[data-balance="unequal"]').waitFor();
  await page.getByText('Échange avec Emma').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/c4-echange-non-equivalent.png` });
  assert.ok(await page.getByRole('button', { name: 'Proposer l’échange' }).isDisabled(), 'une offre non équivalente ne part pas');
  await page.getByRole('button', { name: 'Retirer Le Sommet' }).click();
  await page.getByRole('button', { name: /Nuit des aurores.*dispo/ }).nth(1).click();
  await page.locator('[data-balance="equivalent"]').waitFor();
  await page.getByRole('button', { name: 'Proposer l’échange' }).click();
  await page.getByRole('status').filter({ hasText: /Offre envoyée à Emma/ }).waitFor();
  step('10. sélection multiple : recyclage et échange avec un membre, indicateur d’équivalence');

  await page.getByRole('button', { name: 'Sélectionner' }).click();
  await albumCard(page, 'La Pause café').click();
  await bar.getByText('1 carte sélectionnée').waitFor();
  await page.getByRole('button', { name: 'Membre affiché : Grimpeur' }).click();
  await page.getByRole('option', { name: /Emma/ }).click();
  await page.getByText('Album de Emma').waitFor();
  assert.equal(await bar.count(), 0, 'la sélection ne suit pas dans l’album d’un autre membre');
  assert.equal(await page.getByRole('button', { name: 'Sélectionner' }).getAttribute('aria-pressed'), 'false');
  await page.getByRole('button', { name: 'Membre affiché : Emma' }).click();
  await page.getByRole('option', { name: /Grimpeur/ }).click();
  await page.getByText('Mon album').waitFor();
  step('10b. changer de membre remet l’album à zéro');

  await page.getByRole('tab', { name: /Échanges/ }).click();
  await page.getByText('1 offre à traiter').waitFor();
  await page.getByText(/Ta proposition à Emma/).first().waitFor();
  await page.screenshot({ path: `${OUT}/c5-echanges.png`, fullPage: true });
  await page.getByRole('button', { name: /Contre-proposer/ }).click();
  await page.getByRole('button', { name: 'Envoyer la contre-offre' }).waitFor();
  step('11. échanges reçus et envoyés : accepter, refuser, contre-offre');

  await context.close();
}

async function collectionMobile(browser, problems) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  context.setDefaultTimeout(10_000);
  const page = await context.newPage();
  watch(page, problems);

  await page.goto(`${PLAYER}&section=album`);
  await page.getByText('Mon album').waitFor();
  await page.getByText('Appui : inspecter · Appui long : actions').waitFor();
  const card = albumCard(page, 'Le Feu de camp');
  await card.scrollIntoViewIfNeeded();
  const box = await card.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  const menu = page.getByRole('menu', { name: 'Actions pour Le Feu de camp' });
  await menu.waitFor();
  await assertBeside(page, card, menu, { width: 390, height: 844 });
  for (const item of await menu.getByRole('menuitem').all()) {
    const size = await item.boundingBox();
    assert.ok(size.height >= 44, `entrée de menu de ${size.height}px`);
  }
  await page.screenshot({ path: `${OUT}/c6-menu-mobile.png` });
  await menu.getByRole('menuitem', { name: 'Sélectionner' }).tap();
  const bar = page.getByRole('toolbar', { name: 'Cartes sélectionnées' });
  await bar.getByText('1 carte sélectionnée').waitFor();
  await albumCard(page, 'Nuit des aurores').tap();
  await bar.getByText('2 cartes sélectionnées').waitFor();
  const quit = await bar.getByRole('button', { name: 'Quitter la sélection' }).boundingBox();
  assert.ok(quit.width >= 44 && quit.height >= 44, `« Quitter la sélection » fait ${quit.width}×${quit.height}`);
  const barBox = await bar.boundingBox();
  assert.ok(barBox.y + barBox.height <= 844, 'la barre de sélection reste à l’écran');
  assert.ok((await overflowOf(page)) <= 0, 'pas de débordement horizontal en sélection');
  await page.screenshot({ path: `${OUT}/c6-selection-mobile.png` });
  step('12. mobile : appui long pour le menu à côté de la carte, puis sélection et barre d’action en bas');

  await bar.getByRole('button', { name: 'Quitter la sélection' }).tap();
  await albumCard(page, 'Nuit des aurores').tap();
  const inspector = page.getByRole('dialog', { name: 'Inspecter Nuit des aurores' });
  await inspector.waitFor();
  const stage = await page.getByTestId('tcg-inspector-surface').boundingBox();
  const close = await inspector.getByRole('button', { name: 'Fermer' }).boundingBox();
  assert.ok(close.width >= 44 && close.height >= 44, `bouton Fermer de ${close.width}×${close.height}`);
  assert.ok(stage.x >= 0 && stage.x + stage.width <= 390, 'la carte inspectée tient dans l’écran');
  await page.screenshot({ path: `${OUT}/c7-inspecter-mobile.png` });
  await inspector.getByRole('button', { name: 'Fermer' }).tap();
  step('13. mobile : inspection plein écran');

  await context.close();
}

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const problems = [];
try {
  await player(browser, problems);
  await playerMobile(browser, problems);
  await workshop(browser, problems);
  await shopRefusals(browser, problems);
  await collection(browser, problems);
  await collectionMobile(browser, problems);
  assert.deepEqual(problems, [], 'ni erreur, ni chargement externe');
  step('aucune erreur console, aucun chargement hors de l’origine');
} finally {
  await browser.close();
}
