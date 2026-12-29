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

async function openPhotos(context, query) {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  await page.goto(`${BASE}/?view=photos${query}`);
  await page.getByRole('heading', { name: 'Mes photos' }).waitFor({ timeout: 20_000 });
  return { page, errors };
}

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();

try {
  const desktop = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: 'fr-FR' });

  const member = await openPhotos(desktop, '');
  await slot(member.page, 0).locator('img').waitFor();
  assert.equal(await member.page.getByRole('button', { name: 'Validation' }).count(), 0);
  assert.ok(await member.page.getByText('Rien n’est publié ni généré').isVisible());
  assert.ok(await member.page.getByText('Aucune photo de groupe').isVisible());
  assert.equal(await status(member.page).textContent(), 'En attente de validation');
  await capture(member.page, 'mes-photos-bureau');
  step('bureau : consignes, 2 photos fictives, pas d’onglet Validation pour un membre');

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

  const reviewer = await openPhotos(desktop, '&as=reviewer&section=review');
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
  await noHorizontalOverflow(phone.page, 'mobile');
  await capture(phone.page, 'mes-photos-mobile');
  const phoneReview = await openPhotos(mobile, '&as=reviewer&section=review');
  await phoneReview.page.getByText('Noé (fictif)').click();
  await phoneReview.page.getByRole('button', { name: 'Refuser' }).waitFor();
  await noHorizontalOverflow(phoneReview.page, 'validation mobile');
  await capture(phoneReview.page, 'validation-mobile');
  assert.deepEqual([...phone.errors, ...phoneReview.errors], []);
  step('mobile : page et validation sans débordement');
} finally {
  await browser.close();
}
