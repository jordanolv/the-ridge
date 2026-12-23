import {
  defaultFullArt,
  TCG_CARD_MODES,
  TCG_DEFAULT_FOCUS_Y,
  TCG_RARITIES,
  TCG_SET_STATUSES,
  type TcgCardInput,
  type TcgCardMode,
  type TcgRarity,
  type TcgSetInput,
  type TcgSetStatus,
} from '../tcg.types';
import { scopeTcgStyle, TCG_STYLE_SCOPES, type TcgStyleScope } from '../tcg-style';

export type TcgRuleResult<T> = { ok: true; value: T } | { ok: false; error: string };

export interface TcgSetFields {
  code: string;
  name: string;
  description: string;
  icon: string;
  accentColor: string;
  boosterPrice: number | null;
  status: TcgSetStatus;
  sortOrder: number;
}

export interface TcgCardFields {
  number: number;
  title: string;
  subtitle: string | null;
  categoryLabel: string;
  rarity: TcgRarity;
  fullArt: boolean;
  flavorText: string;
  quote: string | null;
  accentColor: string | null;
  artistCredit: string | null;
  imageAssetId: string | null;
  imageFocusY: number;
  customOverlayAssetId: string | null;
  customOverlayHidesText: boolean;
}

const SET_CODE = /^[A-Z][A-Z0-9]{1,4}$/;
const HEX_COLOR = /^#[0-9A-F]{6}$/;
const ASSET_ID = /^[0-9a-f]{24}$/;

class RuleError extends Error {}

export const fail = (message: string): never => {
  throw new RuleError(message);
};

export function text(raw: unknown, label: string, max: number, { required = false } = {}): string {
  if (raw !== undefined && raw !== null && typeof raw !== 'string') fail(`${label} : texte attendu`);
  const value = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (required && !value) fail(`${label} obligatoire`);
  if ([...value].length > max) fail(`${label} : ${max} caractères maximum`);
  return value;
}

const optionalText = (raw: unknown, label: string, max: number): string | null => text(raw, label, max) || null;

export function integer(raw: unknown, label: string, min: number, max: number): number {
  const value = typeof raw === 'string' && raw.trim() ? Number(raw) : raw;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) fail(`${label} : entier entre ${min} et ${max}`);
  return value as number;
}

export function color(raw: unknown, label: string): string {
  const value = text(raw, label, 7, { required: true }).toUpperCase();
  if (!HEX_COLOR.test(value)) fail(`${label} : couleur #RRGGBB attendue`);
  return value;
}

function assetId(raw: unknown, error: string): string | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw !== 'string' || !ASSET_ID.test(raw)) fail(error);
  return raw as string;
}

export function oneOf<T extends string>(raw: unknown, values: readonly T[], label: string): T {
  if (!values.includes(raw as T)) fail(`${label} inconnu`);
  return raw as T;
}

export function run<T>(build: () => T): TcgRuleResult<T> {
  try {
    return { ok: true, value: build() };
  } catch (error) {
    if (error instanceof RuleError) return { ok: false, error: error.message };
    throw error;
  }
}

export const has = (input: object, key: string) => Object.prototype.hasOwnProperty.call(input, key);

export function only(input: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail('Corps de requête invalide');
  const unknownKey = Object.keys(input as object).find(key => !keys.includes(key));
  if (unknownKey) fail(`Champ inconnu : ${unknownKey}`);
  return input as Record<string, unknown>;
}

const SET_KEYS = ['code', 'name', 'description', 'icon', 'accentColor', 'boosterPrice', 'status', 'sortOrder'] as const;
const CARD_KEYS = ['number', 'title', 'subtitle', 'categoryLabel', 'rarity', 'fullArt', 'flavorText', 'quote', 'accentColor', 'artistCredit', 'imageAssetId', 'imageFocusY', 'customOverlayAssetId', 'customOverlayHidesText'] as const;

export function tcgSetFields(input: TcgSetInput | unknown, current?: TcgSetFields): TcgRuleResult<TcgSetFields> {
  return run(() => {
    const raw = only(input, SET_KEYS);
    const pick = (key: (typeof SET_KEYS)[number]) => (has(raw, key) ? raw[key] : current?.[key]);
    const code = text(pick('code'), 'Code', 5, { required: true }).toUpperCase();
    if (!SET_CODE.test(code)) fail('Code : 2 à 5 caractères, lettres majuscules ou chiffres, commençant par une lettre');
    const price = pick('boosterPrice');
    return {
      code,
      name: text(pick('name'), 'Nom', 60, { required: true }),
      description: text(pick('description'), 'Description', 280),
      icon: text(pick('icon'), 'Icône', 16),
      accentColor: color(pick('accentColor') ?? '#F5C451', 'Couleur'),
      boosterPrice: price === null || price === undefined || price === '' ? null : integer(price, 'Prix du booster', 1, 1000),
      status: oneOf(pick('status') ?? 'draft', TCG_SET_STATUSES, 'Statut'),
      sortOrder: integer(pick('sortOrder') ?? 0, 'Ordre', 0, 999),
    };
  });
}

export function tcgCardFields(input: TcgCardInput | unknown, current?: TcgCardFields): TcgRuleResult<TcgCardFields> {
  return run(() => {
    const raw = only(input, CARD_KEYS);
    const pick = (key: (typeof CARD_KEYS)[number]) => (has(raw, key) ? raw[key] : current?.[key]);
    const accent = pick('accentColor');
    const hidesText = pick('customOverlayHidesText') ?? false;
    if (typeof hidesText !== 'boolean') fail('Masquer le texte : vrai ou faux attendu');
    const rarity = oneOf(pick('rarity'), TCG_RARITIES, 'Rareté');
    const fullArt = pick('fullArt') ?? defaultFullArt(rarity);
    if (typeof fullArt !== 'boolean') fail('Full art : vrai ou faux attendu');
    return {
      number: integer(pick('number'), 'Numéro', 1, 999),
      title: text(pick('title'), 'Titre', 40, { required: true }),
      subtitle: optionalText(pick('subtitle'), 'Sous-titre', 40),
      categoryLabel: text(pick('categoryLabel'), 'Catégorie', 24, { required: true }).toUpperCase(),
      rarity,
      fullArt: fullArt as boolean,
      flavorText: text(pick('flavorText'), 'Texte', 240),
      quote: optionalText(pick('quote'), 'Citation', 160),
      accentColor: accent === null || accent === undefined || accent === '' ? null : color(accent, 'Couleur'),
      artistCredit: optionalText(pick('artistCredit'), 'Crédit', 40),
      imageAssetId: assetId(pick('imageAssetId'), 'Illustration inconnue'),
      imageFocusY: integer(pick('imageFocusY') ?? TCG_DEFAULT_FOCUS_Y, 'Recadrage', 0, 100),
      customOverlayAssetId: assetId(pick('customOverlayAssetId'), 'Overlay inconnu'),
      customOverlayHidesText: hidesText as boolean,
    };
  });
}

export interface TcgOverlayFields {
  scope: 'global' | { setId: string };
  rarity: TcgRarity;
  mode: TcgCardMode;
  assetId: string | null;
  hideText: boolean;
}

export function tcgOverlayFields(input: unknown): TcgRuleResult<TcgOverlayFields> {
  return run(() => {
    const raw = only(input, ['scope', 'rarity', 'mode', 'assetId', 'hideText']);
    const scope = raw.scope === 'global' ? 'global' : { setId: text(raw.scope, 'Série', 24, { required: true }) };
    const hideText = raw.hideText ?? false;
    if (typeof hideText !== 'boolean') fail('Masquer le texte : vrai ou faux attendu');
    return {
      scope,
      rarity: oneOf(raw.rarity, TCG_RARITIES, 'Rareté'),
      mode: oneOf(raw.mode, TCG_CARD_MODES, 'Mode'),
      assetId: assetId(raw.assetId, 'Overlay inconnu'),
      hideText: hideText as boolean,
    };
  });
}

export interface TcgStyleFields {
  scope: TcgStyleScope;
  ownerId: string | null;
  rarity: TcgRarity | null;
  mode: TcgCardMode | null;
  css: string | null;
}

const OWNER_ERRORS: Record<Exclude<TcgStyleScope, 'global'>, string> = { set: 'Série inconnue', card: 'Carte inconnue' };

export function tcgStyleFields(input: unknown): TcgRuleResult<TcgStyleFields> {
  return run(() => {
    const raw = only(input, ['scope', 'ownerId', 'rarity', 'mode', 'css']);
    const scope = oneOf(raw.scope, TCG_STYLE_SCOPES, 'Portée');
    if (raw.css !== null && raw.css !== undefined && typeof raw.css !== 'string') fail('CSS : texte attendu');
    const css = typeof raw.css === 'string' && raw.css.trim() ? raw.css : null;
    if (css !== null) {
      const check = scopeTcgStyle(css, 'verification');
      if (check.ok === false) fail(check.error);
    }
    const ownerId = scope === 'global' ? null : assetId(raw.ownerId, OWNER_ERRORS[scope]);
    if (scope !== 'global' && !ownerId) fail(OWNER_ERRORS[scope]);
    if (scope === 'card') return { scope, ownerId, rarity: null, mode: null, css };
    return { scope, ownerId, rarity: oneOf(raw.rarity, TCG_RARITIES, 'Rareté'), mode: oneOf(raw.mode, TCG_CARD_MODES, 'Mode'), css };
  });
}
