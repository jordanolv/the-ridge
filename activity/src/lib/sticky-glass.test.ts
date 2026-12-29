import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const SRC = join(import.meta.dirname, '..');

/**
 * Au survol, Chromium ne redessine qu'en partie le flou d'un panneau collant posé sur des cartes en verre :
 * une bande claire reste à l'écran sous son ombre (Stats, e2e/home-glass.mjs). Un panneau collant reste opaque.
 */
test('aucun panneau collant ne floute ce qui passe dessous', () => {
  const offenders = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
    .filter(file => file.endsWith('.tsx'))
    .flatMap(file =>
      [...readFileSync(join(SRC, file), 'utf8').matchAll(/className=(["'`{])([^\n]*)/g)]
        .map(match => match[2])
        .filter(classes => /\bsticky\b/.test(classes) && /backdrop-(blur|filter)/.test(classes))
        .map(classes => `${file}: ${classes.slice(0, 80)}`),
    );
  assert.deepEqual(offenders, []);
});
