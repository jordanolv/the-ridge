import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:5173';
const OUT = process.env.OUT ?? 'e2e-shots';
const ORIGIN = new URL(BASE).origin;

const step = (...args) => console.log('✔', ...args);

function watch(page, problems) {
  page.on('pageerror', error => problems.push(`exception : ${error}`));
  page.on('console', message => {
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) problems.push(`console : ${message.text()}`);
  });
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.origin !== ORIGIN) problems.push(`chargement externe : ${request.url()}`);
    if (url.pathname.startsWith('/api/activity/admin/tcg/illustrations')) problems.push(`appel serveur en aperçu : ${request.url()}`);
  });
}

async function run(viewport, label) {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const problems = [];
  try {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
    const page = await context.newPage();
    watch(page, problems);

    await page.goto(`${BASE}/?view=admin&as=admin&section=tcg`);
    await page.getByRole('button', { name: 'Ouvrir le générateur' }).click();
    await page.getByText('Fournisseur simulé (gratuit)').waitFor();
    step(label, 'atelier ouvert depuis le TCG');

    const confirmAccord = page.getByRole('button', { name: 'Confirmer l’accord' });
    await page.getByLabel('Identifiant Discord du membre').fill('100000000000000077');
    await page.getByLabel('Nom affiché dans l’atelier').fill('Second membre fictif');
    assert.equal(await confirmAccord.isDisabled(), true, 'pas d’accord sans la case cochée');
    await page.getByLabel(/a donné son accord explicite/).check();
    await confirmAccord.click();
    await page.getByText('Second membre fictif').first().waitFor();
    step(label, 'accord du membre enregistré');

    const launch = page.getByRole('button', { name: 'Lancer…' });
    assert.equal(await launch.isDisabled(), true, 'pas de lancement sans estimation');
    await page.getByLabel('Membre fictif', { exact: true }).check();
    await page.getByLabel('Camp de base', { exact: true }).check();
    await page.getByRole('button', { name: 'Estimer le coût' }).click();
    await page.getByText(/Total estimé/).waitFor();
    await page.getByText('Fournisseur simulé : rien ne sera facturé.', { exact: false }).waitFor();
    step(label, 'estimation affichée');

    await page.getByLabel('Sommet à l’aube', { exact: true }).check();
    await page.getByText('La sélection a changé : relance l’estimation.').waitFor();
    assert.equal(await launch.isDisabled(), true, 'une estimation périmée ne lance rien');
    await page.getByRole('button', { name: 'Estimer le coût' }).click();
    await page.getByText(/Total estimé/).waitFor();

    await launch.click();
    const dialog = page.getByRole('dialog');
    await dialog.getByText(/Dépense estimée/).waitFor();
    await dialog.getByRole('button', { name: 'Annuler' }).click();
    assert.equal(await page.getByText(/Lot lancé/).count(), 0, 'annuler la confirmation ne lance rien');
    await launch.click();
    await page.getByRole('dialog').getByRole('button', { name: /^Confirmer/ }).click();
    await page.getByText(/Lot lancé : 2 image\(s\)/).waitFor();
    step(label, 'lot pilote lancé après confirmation');

    await page.getByRole('dialog').waitFor({ state: 'detached' });
    const approve = page.getByRole('button', { name: 'Valider', exact: true }).first();
    const approved = page.getByText('Validée', { exact: true }).first();
    await approve.click();
    if (!(await approved.waitFor({ timeout: 5000 }).then(() => true, () => false))) {
      await page.screenshot({ path: `${OUT}/tcg-illustrations-${label}-clic.png` });
      console.error(`${label} : premier clic sur Valider sans effet (${await page.getByRole('button', { name: 'Valider', exact: true }).count()} bouton(s))`);
      await approve.click();
      await approved.waitFor({ timeout: 10000 });
    }
    step(label, 'image validée');

    await page.screenshot({ path: `${OUT}/tcg-illustrations-${label}.png`, fullPage: true });
    assert.deepEqual(problems, []);
  } catch (error) {
    const page = browser.contexts()[0]?.pages()[0];
    if (page) {
      await page.screenshot({ path: `${OUT}/tcg-illustrations-${label}-echec.png`, fullPage: true }).catch(() => {});
      console.error(`--- ${label} : texte de la page ---\n${await page.locator('body').innerText().catch(() => '?')}`);
    }
    console.error(`--- ${label} : problèmes ---\n${problems.join('\n') || 'aucun'}`);
    throw error;
  } finally {
    await browser.close();
  }
}

await run({ width: 1440, height: 1000 }, 'desktop');
await run({ width: 390, height: 844 }, 'mobile');
console.log('Générateur d’illustrations : OK');
