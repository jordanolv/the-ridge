import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const SRC = join(import.meta.dirname, '..');

function utilityBody(css: string, name: string): string {
  const match = css.match(new RegExp(`@utility ${name} \\{([^}]*)\\}`));
  assert.ok(match, `@utility ${name} introuvable`);
  return match[1];
}

/**
 * Une carte posée sur le fond uni n'a rien à flouter, mais son `backdrop-filter` suffit pour que Chromium, au survol
 * d'un bouton à filtre, ne redessine qu'une bande de la carte avec un flou relu sur l'image précédente : la bande rose
 * sous « Acheter » de la boutique (e2e/home-glass.mjs, scénario boutique-bas).
 */
test('les cartes en verre ne floutent pas le fond', () => {
  const css = readFileSync(join(SRC, 'index.css'), 'utf8');
  assert.doesNotMatch(utilityBody(css, 'glass'), /backdrop/);
  assert.match(utilityBody(css, 'glass-blur'), /backdrop-blur/);
});

test('le flou est réservé aux panneaux posés sur une scène ou une surcouche', () => {
  const offenders = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
    .filter(file => file.endsWith('.tsx'))
    .filter(file => {
      const source = readFileSync(join(SRC, file), 'utf8');
      if (!/\bglass-blur\b/.test(source)) return false;
      const overScene = file.startsWith('game/') || file.startsWith('components/theater/');
      const inOverlay = /\b(fixed|absolute) inset-0\b/.test(source);
      return !overScene && !inOverlay;
    });
  assert.deepEqual(offenders, []);
});
