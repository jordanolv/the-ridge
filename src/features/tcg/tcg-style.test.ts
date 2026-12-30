import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TCG_DEFAULT_CSS, TCG_STYLE_PARTS } from '../../../activity/src/components/tcg/tcg-style-presets';
import { resolveTcgFrame, scopeTcgStyle, tcgStyleKey, TCG_STYLE_MAX_LENGTH, type TcgStyleView } from './tcg-style';

const PREFIX = '.tcg-card .tcg-card__body[data-tcg-style="k"]';

const scoped = (css: string) => {
  const result = scopeTcgStyle(css, 'k');
  assert.equal(result.ok, true, result.ok ? '' : result.error);
  return (result as { css: string }).css;
};

const refused = (css: string, pattern: RegExp) => {
  const result = scopeTcgStyle(css, 'k');
  assert.equal(result.ok, false, `accepté : ${css}`);
  assert.match((result as { error: string }).error, pattern);
};

test('style TCG : chaque sélecteur est préfixé par la portée de la carte', () => {
  assert.equal(
    scoped('[data-tcg="titre"], [data-tcg=code] { color: #fff; font-weight: 800 }'),
    `${PREFIX} [data-tcg="titre"], ${PREFIX} [data-tcg=code] {\n  color: #fff;\n  font-weight: 800;\n}`,
  );
  assert.equal(scoped('> [data-tcg="cadre"]::before { content: "★" }'), `${PREFIX} > [data-tcg="cadre"]::before {\n  content: "★";\n}`);
  assert.equal(scoped(':is(h1, [data-tcg="cadre"]) { --x: 1 }'), `${PREFIX} :is(h1, [data-tcg="cadre"]) {\n  --x: 1;\n}`);
});

test('style TCG : commentaires retirés, valeurs conservées, CSS vide accepté', () => {
  assert.equal(scoped('/* cadre */ [data-tcg="cadre"] { background: linear-gradient(90deg, red 0%, blue 100%) /* fin */ ; }'), `${PREFIX} [data-tcg="cadre"] {\n  background: linear-gradient(90deg, red 0%, blue 100%);\n}`);
  assert.equal(scoped('  /* rien */  '), '');
  assert.equal(scoped('[data-tcg="titre"] { }'), '');
});

test('style TCG : aucune ressource externe', () => {
  refused('[data-tcg="cadre"] { background: url(https://exemple.fr/a.png) }', /ressource externe/);
  refused('[data-tcg="cadre"] { background: URL ( "a.png" ) }', /ressource externe/);
  refused('[data-tcg="cadre"] { background-image: image-set("a.png" 1x) }', /ressource externe/);
  refused('[data-tcg="cadre"] { background: -webkit-image-set("a.png" 1x) }', /ressource externe/);
  refused('[data-tcg="cadre"] { background: cross-fade(red, blue) }', /ressource externe/);
  refused('[data-tcg="cadre"] { background: u\\72l(a.png) }', /Antislash/);
  refused('@import "https://exemple.fr/x.css";', /@/);
  refused('@font-face { font-family: x; src: local(x) }', /@/);
  refused('[data-tcg="cadre"] { behavior: x }', /Propriété interdite/);
});

test('style TCG : impossible de sortir de la carte ou de la balise style', () => {
  refused('+ div { color: red }', /hors de la carte/);
  refused('~ * { color: red }', /hors de la carte/);
  refused('& { color: red }', /&/);
  refused('[data-tcg="titre"] { color: red } } body { color: red }', /Accolade fermante/);
  refused('[data-tcg="titre"] { color: red; [data-tcg="code"] { color: blue } }', /imbriqué/);
  refused('[data-tcg="titre"] { color: red', /non fermée/);
  refused('[data-tcg="titre"] { content: "</style><script>" }', /</);
  refused('[data-tcg="titre"] { content: "a\nb" }', /Chaîne/);
  refused('[data-tcg="titre"]', /sans bloc/);
  refused('[data-tcg="titre"], { color: red }', /Sélecteur vide/);
  refused('{ color: red }', /Sélecteur vide/);
  refused('[data-tcg="titre"] { color }', /Déclaration invalide/);
  refused('[data-tcg="titre"] { col or: red }', /Propriété invalide/);
  refused('/* ouvert', /Commentaire non fermé/);
  refused('x'.repeat(TCG_STYLE_MAX_LENGTH + 1), /caractères maximum/);
});

test('style TCG : l’erreur donne la ligne', () => {
  refused('[data-tcg="titre"] {\n  color: red;\n  background: url(x);\n}', /ligne 3/);
});

test('style TCG : la clé suit le contenu', () => {
  assert.equal(tcgStyleKey('a { color: red }'), tcgStyleKey('a { color: red }'));
  assert.notEqual(tcgStyleKey('a { color: red }'), tcgStyleKey('a { color: blue }'));
  assert.match(tcgStyleKey('a'), /^[0-9a-z]+$/);
});

test('style TCG : carte, puis série, puis global ; à portée égale, l’overlay PNG reste prioritaire', () => {
  const style = (scope: TcgStyleView['scope'], ownerId: string | null, rarity: TcgStyleView['rarity'], mode: TcgStyleView['mode'], css: string): TcgStyleView => ({
    scope,
    ownerId,
    rarity,
    mode,
    css,
    updatedAt: '2026-12-21T12:00:00.000Z',
  });
  const styles = [
    style('global', null, 'rare', 'classic', 'global'),
    style('global', null, 'rare', 'fullArt', 'global-full'),
    style('set', 'S1', 'rare', 'classic', 'serie'),
    style('card', 'C1', null, null, 'carte'),
  ];
  const card = (id: string, setId: string, fields: { fullArt?: boolean; rarity?: 'rare' | 'epic'; customOverlayAssetId?: string } = {}) => ({
    id,
    setId,
    rarity: fields.rarity ?? 'rare',
    fullArt: fields.fullArt ?? false,
    customOverlayAssetId: fields.customOverlayAssetId ?? null,
    customOverlayHidesText: false,
  });
  const css = (frame: { style: TcgStyleView | null }) => frame.style?.css ?? null;
  assert.equal(css(resolveTcgFrame(card('C1', 'S1'), [], [], styles)), 'carte');
  assert.equal(css(resolveTcgFrame(card('C2', 'S1'), [], [], styles)), 'serie');
  assert.equal(css(resolveTcgFrame(card('C2', 'S2'), [], [], styles)), 'global');
  assert.equal(css(resolveTcgFrame(card('C2', 'S1', { fullArt: true }), [], [], styles)), 'global-full');
  assert.deepEqual(resolveTcgFrame(card('C3', 'S1', { rarity: 'epic' }), [], [], styles), { overlay: null, style: null });
  assert.deepEqual(resolveTcgFrame(card('C3', 'S1', { rarity: 'epic' }), undefined, undefined, undefined), { overlay: null, style: null });

  const png = { rarity: 'rare' as const, mode: 'classic' as const, assetId: 'a'.repeat(24), hideText: true };
  const pngFrame = { overlay: { assetId: png.assetId, url: `/api/tcg/assets/${png.assetId}`, hideText: true }, style: null };
  assert.deepEqual(resolveTcgFrame(card('C2', 'S1'), [png], [], styles), pngFrame);
  assert.deepEqual(resolveTcgFrame(card('C2', 'S2'), [], [png], styles), pngFrame);
  assert.equal(css(resolveTcgFrame(card('C2', 'S1'), [], [png], styles)), 'serie');
  assert.equal(css(resolveTcgFrame(card('C1', 'S1'), [png], [png], styles)), 'carte');
  assert.equal(resolveTcgFrame(card('C1', 'S1', { customOverlayAssetId: 'b'.repeat(24) }), [], [], styles).overlay?.assetId, 'b'.repeat(24));
});

const componentFile = (name: string) => readFileSync(join(__dirname, '../../../activity/src/components/tcg', name), 'utf8');

test('style TCG : le CSS de départ est valide et reprend les valeurs du cadre actuel', () => {
  const base = componentFile('tcg-card.css').replace(/\s+/g, ' ');
  for (const [mode, css] of Object.entries(TCG_DEFAULT_CSS)) {
    assert.equal(scopeTcgStyle(css, 'k').ok, true, mode);
    const declarations = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([a-z-]+):\s*([^;{}]+);/g)];
    assert.ok(declarations.length > 10, mode);
    for (const [, property, value] of declarations) {
      if (property === 'stroke') continue;
      const declaration = `${property}: ${value.replace(/\s+/g, ' ').trim()};`;
      assert.ok(base.includes(declaration), `${mode} : ${declaration} absent de tcg-card.css`);
    }
  }
});

test('style TCG : chaque partie documentée existe dans le composant, et le CSS de départ n’en vise pas d’autre', () => {
  const markup = componentFile('TcgCard.tsx') + componentFile('TcgFrame.tsx');
  const parts = new Set(TCG_STYLE_PARTS.map(({ part }) => part));
  for (const part of parts) assert.ok(markup.includes(`data-tcg="${part}"`), part);
  for (const css of Object.values(TCG_DEFAULT_CSS)) {
    for (const [, part] of css.matchAll(/\[data-tcg="([^"]+)"\]/g)) assert.ok(parts.has(part), part);
  }
});
