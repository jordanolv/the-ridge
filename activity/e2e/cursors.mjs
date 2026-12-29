import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:5173';
const OUT = process.env.OUT ?? 'e2e-shots';
const PAGES = [
  { name: 'accueil', query: '' },
  { name: 'inventaire', query: '?view=inventory' },
  { name: 'tcg', query: '?view=tcg' },
  { name: 'boutique', query: '?view=shop' },
  { name: 'soirees', query: '?view=parties' },
  { name: 'stats', query: '?view=stats' },
  { name: 'rocket-league', query: '?view=rocket-league' },
  { name: 'ascension', query: '?view=ascension' },
  { name: 'admin', query: '?view=admin&as=admin' },
];

const step = (...args) => console.log('✔', ...args);

/** Curseur attendu pour chaque contrôle visible ; une classe `cursor-*` posée à la main garde la main. */
async function cursorProblems(page) {
  return page.evaluate(() => {
    const TEXT_INPUTS = new Set(['text', 'search', 'email', 'url', 'number', 'password', 'tel', '']);
    const problems = [];
    const visible = element => {
      const box = element.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && getComputedStyle(element).visibility !== 'hidden';
    };
    const describe = element => `${element.tagName.toLowerCase()} « ${(element.getAttribute('aria-label') ?? element.textContent ?? '').trim().slice(0, 40)} »`;
    for (const element of document.querySelectorAll('button, [role="button"], [role="tab"], select, input, textarea, a[href]')) {
      if (!visible(element)) continue;
      if ([...element.classList].some(name => /(^|:)cursor-/.test(name))) continue;
      const cursor = getComputedStyle(element).cursor;
      const disabled = element.matches(':disabled, [aria-disabled="true"]');
      const textual = element.tagName === 'TEXTAREA' || (element.tagName === 'INPUT' && TEXT_INPUTS.has(element.getAttribute('type') ?? ''));
      const expected = disabled ? ['not-allowed'] : textual ? ['auto', 'text'] : ['pointer'];
      if (!expected.includes(cursor)) problems.push(`${describe(element)} : ${cursor} (attendu ${expected.join(' ou ')})`);
    }
    return problems;
  });
}

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'fr-FR' });
const failures = {};
let checked = 0;
for (const { name, query } of PAGES) {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  await page.goto(`${BASE}/${query}`);
  await page.waitForFunction(() => document.querySelectorAll('main button, [data-testid="ascension"] button, button').length > 3, null, { timeout: 20_000 });
  await page.waitForTimeout(1200);
  const problems = await cursorProblems(page);
  checked += await page.locator('button').count();
  if (problems.length) failures[name] = problems;
  if (errors.length) failures[`${name} (exceptions)`] = errors;
  await page.close();
}
await browser.close();
assert.deepEqual(failures, {}, 'chaque contrôle cliquable montre la main, chaque contrôle désactivé l’interdiction, chaque champ le curseur de saisie');
step(`curseurs cohérents sur ${PAGES.length} pages (${checked} boutons)`);
