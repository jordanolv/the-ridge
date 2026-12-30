import { tcgAssetUrl, type TcgCardMode, type TcgOverlaySlot, type TcgRarity, type TcgResolvedOverlay } from './tcg.types';

export const TCG_STYLE_MAX_LENGTH = 20_000;
const MAX_RULES = 400;

export const TCG_STYLE_SCOPES = ['global', 'set', 'card'] as const;
export type TcgStyleScope = (typeof TCG_STYLE_SCOPES)[number];

export interface TcgStyleView {
  scope: TcgStyleScope;
  ownerId: string | null;
  rarity: TcgRarity | null;
  mode: TcgCardMode | null;
  css: string;
  updatedAt: string;
}

export interface TcgStyleInput {
  scope: TcgStyleScope;
  ownerId?: string | null;
  rarity?: TcgRarity | null;
  mode?: TcgCardMode | null;
  css: string | null;
}

export type TcgStyleCheck = { ok: true; css: string } | { ok: false; error: string };

export interface TcgStyledCard {
  id: string;
  setId: string;
  rarity: TcgRarity;
  fullArt: boolean;
  customOverlayAssetId: string | null;
  customOverlayHidesText: boolean;
}

export interface TcgResolvedFrame {
  overlay: TcgResolvedOverlay | null;
  style: TcgStyleView | null;
}

const overlayOf = (assetId: string, hideText: boolean): TcgResolvedOverlay => ({ assetId, url: tcgAssetUrl(assetId), hideText });

export function resolveTcgFrame(
  card: TcgStyledCard,
  setSlots: readonly TcgOverlaySlot[] | undefined,
  globalSlots: readonly TcgOverlaySlot[] | undefined,
  styles: readonly TcgStyleView[] | undefined,
): TcgResolvedFrame {
  if (card.customOverlayAssetId) return { overlay: overlayOf(card.customOverlayAssetId, card.customOverlayHidesText), style: null };
  const own = styles?.find(style => style.scope === 'card' && style.ownerId === card.id);
  if (own) return { overlay: null, style: own };
  const mode: TcgCardMode = card.fullArt ? 'fullArt' : 'classic';
  const levels: [readonly TcgOverlaySlot[] | undefined, TcgStyleScope, string | null][] = [
    [setSlots, 'set', card.setId],
    [globalSlots, 'global', null],
  ];
  for (const [slots, scope, ownerId] of levels) {
    const slot = slots?.find(candidate => candidate.rarity === card.rarity && candidate.mode === mode);
    if (slot) return { overlay: overlayOf(slot.assetId, slot.hideText), style: null };
    const style = styles?.find(candidate => candidate.scope === scope && candidate.ownerId === ownerId && candidate.rarity === card.rarity && candidate.mode === mode);
    if (style) return { overlay: null, style };
  }
  return { overlay: null, style: null };
}

export function tcgStyleKey(css: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < css.length; index++) {
    hash ^= css.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

export const tcgStyleSelector = (key: string): string => `.tcg-card .tcg-card__body[data-tcg-style="${key}"]`;

const EXTERNAL_FUNCTION = /(?:^|[^a-z0-9_-])(url|image|image-set|-webkit-image-set|cross-fade|element|src|paint|expression)\s*\(/i;
const FORBIDDEN_PROPERTIES = new Set(['behavior', '-moz-binding']);
const PROPERTY = /^(--[\w-]+|-?[a-z][a-z0-9-]*)$/i;

class StyleError extends Error {
  constructor(
    message: string,
    readonly at: number,
  ) {
    super(message);
  }
}

function withoutComments(source: string): string {
  let out = '';
  let quote: string | null = null;
  for (let index = 0; index < source.length; index++) {
    const char = source[index];
    if (quote) {
      if (char === '\n') throw new StyleError('Chaîne non fermée avant la fin de ligne', index);
      if (char === quote) quote = null;
      out += char;
    } else if (char === '"' || char === "'") {
      quote = char;
      out += char;
    } else if (char === '/' && source[index + 1] === '*') {
      const end = source.indexOf('*/', index + 2);
      if (end < 0) throw new StyleError('Commentaire non fermé', index);
      out += source.slice(index, end + 2).replace(/[^\n]/g, ' ');
      index = end + 1;
    } else {
      out += char;
    }
  }
  if (quote) throw new StyleError('Chaîne non fermée', source.length - 1);
  return out;
}

function forbiddenCharacters(text: string): void {
  const backslash = text.indexOf('\\');
  if (backslash >= 0) throw new StyleError('Antislash interdit : écris le caractère directement', backslash);
  const chevron = text.indexOf('<');
  if (chevron >= 0) throw new StyleError('Caractère < interdit', chevron);
  const external = EXTERNAL_FUNCTION.exec(text);
  if (external) throw new StyleError(`${external[1]}() interdit : aucune ressource externe, utilise des dégradés et des couleurs`, external.index);
}

interface Piece {
  text: string;
  at: number;
}

function splitTopLevel(text: string, at: number, separator: string): Piece[] {
  const pieces: Piece[] = [];
  let depth = 0;
  let quote: string | null = null;
  let start = 0;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quote) {
      if (char === quote) quote = null;
    } else if (char === '"' || char === "'") quote = char;
    else if (char === '(' || char === '[') depth++;
    else if (char === ')' || char === ']') depth--;
    else if (char === separator && depth === 0) {
      pieces.push({ text: text.slice(start, index), at: at + start });
      start = index + 1;
    }
  }
  pieces.push({ text: text.slice(start), at: at + start });
  return pieces;
}

interface RawRule {
  prelude: Piece;
  block: Piece;
}

function readRules(text: string): RawRule[] {
  const rules: RawRule[] = [];
  let index = 0;
  const scan = (stopAtBrace: boolean): number => {
    let depth = 0;
    let quote: string | null = null;
    for (; index < text.length; index++) {
      const char = text[index];
      if (quote) {
        if (char === quote) quote = null;
        continue;
      }
      if (char === '"' || char === "'") quote = char;
      else if (char === '@') throw new StyleError('Les règles @ (@import, @media, @font-face…) sont interdites', index);
      else if (char === '(' || char === '[') depth++;
      else if (char === ')' || char === ']') {
        if (--depth < 0) throw new StyleError(`« ${char} » en trop`, index);
      } else if (char === '{') {
        if (!stopAtBrace) throw new StyleError('Bloc imbriqué non pris en charge : un sélecteur, puis ses propriétés', index);
        if (depth === 0) return index;
      } else if (char === '}') {
        if (stopAtBrace) throw new StyleError('Accolade fermante en trop', index);
        if (depth === 0) return index;
      } else if (char === ';' && stopAtBrace) throw new StyleError('Point-virgule hors d’un bloc { … }', index);
    }
    return -1;
  };
  while (index < text.length) {
    if (!text.slice(index).trim()) break;
    const start = index;
    const open = scan(true);
    if (open < 0) throw new StyleError('Sélecteur sans bloc { … }', start + (text.slice(start).length - text.slice(start).trimStart().length));
    index = open + 1;
    const close = scan(false);
    if (close < 0) throw new StyleError('Accolade non fermée', open);
    rules.push({ prelude: { text: text.slice(start, open), at: start }, block: { text: text.slice(open + 1, close), at: open + 1 } });
    index = close + 1;
    if (rules.length > MAX_RULES) throw new StyleError(`${MAX_RULES} règles maximum`, start);
  }
  return rules;
}

function scopedSelectors(prelude: Piece, prefix: string): string[] {
  return splitTopLevel(prelude.text, prelude.at, ',').map(({ text, at }) => {
    const selector = text.trim().replace(/\s+/g, ' ');
    if (!selector) throw new StyleError('Sélecteur vide', at);
    if (/^[+~]/.test(selector)) throw new StyleError('Sélecteur hors de la carte : + et ~ ne peuvent pas ouvrir un sélecteur', at);
    if (selector.includes('&')) throw new StyleError('& non pris en charge : chaque sélecteur vise déjà l’intérieur de la carte', at);
    return `${prefix} ${selector}`;
  });
}

function declarations(block: Piece): string[] {
  return splitTopLevel(block.text, block.at, ';').flatMap(({ text, at }) => {
    if (!text.trim()) return [];
    const colon = text.indexOf(':');
    const property = colon < 0 ? '' : text.slice(0, colon).trim();
    const value = colon < 0 ? '' : text.slice(colon + 1).trim().replace(/\s+/g, ' ');
    const offset = at + (text.length - text.trimStart().length);
    if (colon < 0 || !value) throw new StyleError(`Déclaration invalide : « ${text.trim()} »`, offset);
    if (!PROPERTY.test(property)) throw new StyleError(`Propriété invalide : « ${property} »`, offset);
    const name = property.startsWith('--') ? property : property.toLowerCase();
    if (FORBIDDEN_PROPERTIES.has(name)) throw new StyleError(`Propriété interdite : ${name}`, offset);
    return [`  ${name}: ${value};`];
  });
}

export function scopeTcgStyle(source: unknown, key: string): TcgStyleCheck {
  if (typeof source !== 'string') return { ok: false, error: 'CSS : texte attendu' };
  if (source.length > TCG_STYLE_MAX_LENGTH) return { ok: false, error: `CSS : ${TCG_STYLE_MAX_LENGTH} caractères maximum` };
  if (!/^[0-9a-z-]+$/.test(key)) return { ok: false, error: 'Clé de style invalide' };
  try {
    const text = withoutComments(source);
    forbiddenCharacters(text);
    const prefix = tcgStyleSelector(key);
    const rules = readRules(text).flatMap(({ prelude, block }) => {
      const selectors = scopedSelectors(prelude, prefix);
      const body = declarations(block);
      return body.length ? [`${selectors.join(', ')} {\n${body.join('\n')}\n}`] : [];
    });
    return { ok: true, css: rules.join('\n') };
  } catch (error) {
    if (!(error instanceof StyleError)) throw error;
    const line = source.slice(0, error.at).split('\n').length;
    return { ok: false, error: `${error.message} (ligne ${line})` };
  }
}
