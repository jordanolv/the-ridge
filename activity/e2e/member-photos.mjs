import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:5173';
const OUT = process.env.OUT ?? 'e2e-shots';
const step = (...args) => console.log('✔', ...args);

/** Images fictives dessinées par le navigateur : aucun fichier réel ne sert au test. */
async function fakePhoto(page, width, height, hue) {
  const dataUrl = await page.evaluate(
    ([w, h, color]) => {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const context = canvas.getContext('2d');
      context.fillStyle = `hsl(${color} 60% 70%)`;
      context.fillRect(0, 0, w, h);
      context.fillStyle = '#16212f';
      context.beginPath();
      context.arc(w / 2, h / 2.6, Math.min(w, h) / 4, 0, Math.PI * 2);
      context.fill();
      return canvas.toDataURL('image/png');
    },
    [width, height, hue],
  );
  return { name: `fictive-${width}x${height}.png`, mimeType: 'image/png', buffer: Buffer.from(dataUrl.split(',')[1], 'base64') };
}

const slot = (page, index) => page.getByTestId(`photo-slot-${index}`);
const status = page => page.getByTestId('photo-status').first();

async function capture(page, name) {
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
}

async function noHorizontalOverflow(page, label) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 1, `${label} : débordement horizontal de ${overflow} px`);
}

async function open(context, query, heading) {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  await page.goto(`${BASE}/?${query}`);
  await page.getByRole('heading', { name: heading }).first().waitFor({ timeout: 20_000 });
  return { page, errors };
}

/** Le bouton Discord « Upload photo » (`activity:open:photos`) lance la même cible que `?view=photos`. */
const openPhotos = (context, query) => open(context, `view=photos${query}`, 'Mes photos');
const openReview = context => open(context, 'view=me&section=review&as=reviewer', 'Grimpeur');

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();

try {
  const desktop = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: 'fr-FR' });

  const home = await open(desktop, 'view=home', 'Grimpeur');
  assert.equal(await home.page.getByRole('navigation').getByRole('button', { name: 'Mes photos' }).count(), 0);
  const profileLink = home.page.getByTestId('my-profile-link').first();
  assert.equal(await profileLink.evaluate(node => getComputedStyle(node).cursor), 'pointer');
  await profileLink.click();
  await home.page.getByRole('tab', { name: /Ma bio/ }).waitFor();
  assert.equal(await profileLink.getAttribute('aria-current'), 'page');
  assert.equal(await home.page.getByRole('tab', { name: /Validation/ }).count(), 0);
  const bio = home.page.getByLabel('Quelques mots affichés sur ta carte /me');
  await bio.fill('Toujours partant pour une cordée');
  await home.page.getByRole('button', { name: 'Enregistrer' }).click();
  await home.page.getByRole('status').filter({ hasText: 'Bio enregistrée' }).waitFor();
  await capture(home.page, 'mon-profil-bio-bureau');
  await home.page.getByRole('tab', { name: /Comptes & perso/ }).click();
  await home.page.getByTestId('epic-account').waitFor();
  await home.page.getByRole('button', { name: 'Changer dans l’inventaire' }).waitFor();
  await capture(home.page, 'mon-profil-comptes-bureau');
  assert.deepEqual(home.errors, []);
  step('Mon profil : ouvert par le pseudo, absent du menu, bio enregistrée, comptes et perso');

  const soon = await open(desktop, 'view=tcg&tcg=soon', 'Ridge TCG');
  await soon.page.getByTestId('tcg-coming-soon').waitFor();
  assert.equal(await soon.page.getByRole('tab', { name: /Boosters|Album|Échanges/ }).count(), 0);
  await capture(soon.page, 'tcg-bientot-bureau');
  await soon.page.getByRole('button', { name: 'Déposer mes portraits' }).click();
  await soon.page.getByRole('heading', { name: 'Mes photos' }).waitFor();
  assert.equal(await soon.page.getByRole('tab', { name: /Mes photos/, selected: true }).count(), 1);
  assert.deepEqual(soon.errors, []);
  step('Ridge TCG fermé : écran « Bientôt disponible », raccourci vers Mon profil → Mes photos');

  const pill = page => page.getByTestId('photos-reminder');
  const withPhotos = await open(desktop, 'view=home', 'Grimpeur');
  await withPhotos.page.waitForTimeout(800);
  assert.equal(await pill(withPhotos.page).count(), 0, 'des photos déjà envoyées : aucune pastille');
  const failing = await open(desktop, 'view=home&photos=error', 'Grimpeur');
  await failing.page.waitForTimeout(800);
  assert.equal(await pill(failing.page).count(), 0, 'lecture en échec : aucun faux rappel');
  step('pastille absente avec des photos envoyées ou si la lecture échoue');

  const empty = await open(desktop, 'view=home&photos=none', 'Grimpeur');
  await pill(empty.page).waitFor();
  const [pillBox, barBox] = await Promise.all([pill(empty.page).boundingBox(), empty.page.getByTestId('top-bar').boundingBox()]);
  assert.ok(pillBox.y - barBox.y < 12 && pillBox.x > 1280 / 2, 'pastille en haut à droite de la page');
  assert.equal(await pill(empty.page).innerText(), 'AJOUTER MES PHOTOS');
  await capture(empty.page, 'pastille-photos-bureau');
  await pill(empty.page).click();
  await empty.page.getByRole('tab', { name: /Mes photos/, selected: true }).waitFor();
  assert.equal(await pill(empty.page).count(), 0, 'pastille masquée sur Mon profil');
  await slot(empty.page, 0).locator('input[type=file]').setInputFiles(await fakePhoto(empty.page, 900, 1200, 40));
  await empty.page.getByText('1 photo sur 3').waitFor();
  await empty.page.locator('aside nav').getByRole('button', { name: 'Accueil' }).click();
  await empty.page.getByTestId('home-shortcuts').waitFor();
  assert.equal(await pill(empty.page).count(), 0, 'pastille partie dès le premier envoi');
  assert.deepEqual([...withPhotos.errors, ...failing.errors, ...empty.errors], []);
  step('pastille « Ajouter mes photos » : mène à Mes photos et disparaît dès le premier envoi');

  const calm = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: 'fr-FR', reducedMotion: 'reduce' });
  const still = await open(calm, 'view=home&photos=none', 'Grimpeur');
  await pill(still.page).waitFor();
  const animations = await still.page.evaluate(() =>
    ['[data-testid="photos-reminder"]', 'main .animate-page-in', 'main .animate-rise'].map(selector => getComputedStyle(document.querySelector(selector)).animationName),
  );
  assert.deepEqual(animations, ['none', 'none', 'none'], 'mouvement réduit : contenu affiché sans animation');
  await calm.close();
  step('mouvement réduit : pastille, page et cartes sans animation');

  const locked = await open(desktop, 'view=tcg&tcg=soon&photos=none', 'Ridge TCG');
  await locked.page.getByRole('button', { name: 'Déposer mes portraits' }).click();
  await locked.page.getByText('0 photo sur 3').waitFor();
  await slot(locked.page, 0).locator('input[type=file]').setInputFiles(await fakePhoto(locked.page, 1200, 1500, 300));
  await slot(locked.page, 1).locator('input[type=file]').setInputFiles(await fakePhoto(locked.page, 1200, 1500, 160));
  await locked.page.getByText('2 photos sur 3').waitFor();
  assert.equal(await status(locked.page).textContent(), 'En attente de validation');
  assert.deepEqual(locked.errors, []);
  step('Ridge TCG verrouillé : l’envoi des photos fonctionne et passe en attente de validation');

  const member = await openPhotos(desktop, '');
  assert.equal(await member.page.getByRole('tab', { name: /Mes photos/, selected: true }).count(), 1);
  await slot(member.page, 0).locator('img').waitFor();
  assert.equal(await member.page.getByRole('tab', { name: /Validation/ }).count(), 0);
  assert.ok(await member.page.getByText('Rien n’est publié ni généré').isVisible());
  assert.ok(await member.page.getByText('Aucune photo de groupe').isVisible());
  assert.equal(await status(member.page).textContent(), 'En attente de validation');
  await capture(member.page, 'mes-photos-bureau');
  step('lien « Upload photo » : Mon profil sur Mes photos, consignes, 2 photos fictives, pas d’onglet Validation pour un membre');

  await slot(member.page, 2).locator('input[type=file]').setInputFiles(await fakePhoto(member.page, 400, 400, 20));
  await member.page.getByRole('alert').filter({ hasText: 'trop petite' }).waitFor();
  step('photo trop petite refusée avec ses dimensions');

  await slot(member.page, 2).locator('input[type=file]').setInputFiles(await fakePhoto(member.page, 900, 1200, 200));
  await member.page.getByText('3 photos sur 3').waitFor();
  await slot(member.page, 0).locator('input[type=file]').setInputFiles(await fakePhoto(member.page, 1200, 1500, 120));
  await member.page.getByText('3 photos sur 3').waitFor();
  assert.equal(await slot(member.page, 0).getByRole('button', { name: 'Remplacer' }).count(), 1);
  step('ajout du 3e emplacement puis remplacement du 1er');

  await member.page.getByRole('button', { name: 'Supprimer mes photos' }).click();
  await member.page.getByRole('button', { name: 'Oui, tout supprimer' }).click();
  await member.page.getByText('0 photo sur 3').waitFor();
  assert.equal(await status(member.page).textContent(), 'Aucune photo');
  assert.equal(await member.page.getByRole('button', { name: 'Ajouter' }).count(), 3);
  await capture(member.page, 'mes-photos-vide-bureau');
  assert.deepEqual(member.errors, []);
  step('« Supprimer mes photos » vide les trois emplacements');

  const reviewer = await openReview(desktop);
  await capture(reviewer.page, 'validation-liste-bureau');
  await reviewer.page.getByText('Camille (fictif)').click();
  await reviewer.page.getByRole('button', { name: 'Valider' }).click();
  await reviewer.page.getByTestId('photo-status').filter({ hasText: 'Validées' }).waitFor();
  await capture(reviewer.page, 'validation-bureau');
  await reviewer.page.getByRole('button', { name: 'Refuser' }).click();
  await reviewer.page.getByTestId('photo-status').filter({ hasText: 'Refusées' }).waitFor();
  await reviewer.page.getByRole('button', { name: 'Tous les membres' }).click();
  await reviewer.page.getByText('Inès (fictif)').waitFor();
  assert.deepEqual(reviewer.errors, []);
  step('validation : Camille validée puis refusée, retour à la liste');

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'fr-FR' });
  const phone = await openPhotos(mobile, '');
  await slot(phone.page, 0).locator('img').waitFor();
  assert.equal(await phone.page.getByTestId('top-bar').getByTestId('my-profile-link').getAttribute('aria-current'), 'page');
  await noHorizontalOverflow(phone.page, 'mobile');
  await capture(phone.page, 'mes-photos-mobile');
  const slotsTop = (await slot(phone.page, 0).boundingBox()).y;
  assert.ok(slotsTop < 844, 'mobile : les emplacements sont visibles sans défiler');
  const phoneEmpty = await open(mobile, 'view=home&photos=none', 'Grimpeur');
  await pill(phoneEmpty.page).waitFor();
  assert.equal(await pill(phoneEmpty.page).innerText(), 'PHOTOS');
  const pillSize = await pill(phoneEmpty.page).boundingBox();
  assert.ok(pillSize.x + pillSize.width <= 390, 'mobile : pastille dans l’écran');
  await capture(phoneEmpty.page, 'pastille-photos-mobile');
  await pill(phoneEmpty.page).tap();
  await phoneEmpty.page.getByRole('tab', { name: /Mes photos/, selected: true }).waitFor();
  await noHorizontalOverflow(phoneEmpty.page, 'mobile sans photo');
  await capture(phoneEmpty.page, 'mes-photos-vide-mobile');
  assert.deepEqual(phoneEmpty.errors, []);
  const phoneReview = await openReview(mobile);
  await phoneReview.page.getByText('Noé (fictif)').click();
  await phoneReview.page.getByRole('button', { name: 'Refuser' }).waitFor();
  await noHorizontalOverflow(phoneReview.page, 'validation mobile');
  await capture(phoneReview.page, 'validation-mobile');
  assert.deepEqual([...phone.errors, ...phoneReview.errors], []);
  step('mobile : page et validation sans débordement');
} finally {
  await browser.close();
}
