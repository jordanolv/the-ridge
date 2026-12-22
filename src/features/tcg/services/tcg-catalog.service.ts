import { createHash } from 'node:crypto';
import {
  TCG_OVERLAY_TYPES,
  tcgAssetUrl,
  type TcgAssetKind,
  type TcgAssetUploadView,
  type TcgCardView,
  type TcgConfigView,
  type TcgImageType,
  type TcgSetCardsView,
  type TcgSetView,
  type TcgWorkshopView,
} from '../tcg.types';
import type { TcgStyleView } from '../tcg-style';
import {
  tcgCardFields,
  tcgOverlayFields,
  tcgSetFields,
  tcgStyleFields,
  type TcgCardFields,
  type TcgOverlayFields,
  type TcgSetFields,
  type TcgStyleFields,
} from './tcg-catalog.rules';
import { checkTcgImage } from './tcg-image.validation';

export type TcgResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string };

export class TcgDuplicateError extends Error {}

export interface TcgCatalogStore {
  config(guildId: string): Promise<TcgConfigView>;
  listSets(guildId: string): Promise<TcgSetView[]>;
  findSet(guildId: string, setId: string): Promise<TcgSetView | null>;
  createSet(guildId: string, fields: TcgSetFields): Promise<TcgSetView>;
  updateSet(guildId: string, setId: string, fields: TcgSetFields): Promise<TcgSetView | null>;
  listCards(guildId: string, setId: string): Promise<TcgCardView[]>;
  findCard(guildId: string, cardId: string): Promise<TcgCardView | null>;
  createCard(guildId: string, setId: string, fields: TcgCardFields): Promise<TcgCardView>;
  updateCard(guildId: string, cardId: string, fields: TcgCardFields): Promise<TcgCardView | null>;
  deleteCard(guildId: string, cardId: string): Promise<boolean>;
  saveOverlay(guildId: string, fields: TcgOverlayFields): Promise<{ previousAssetId: string | null } | false>;
  assetReferences(guildId: string, assetId: string): Promise<number>;
}

export interface TcgStoredAsset {
  data: Buffer;
  contentType: TcgImageType;
  sha256: string;
}

export interface TcgAssetStore {
  save(guildId: string, asset: TcgStoredAsset): Promise<string>;
  contentType(guildId: string, assetId: string): Promise<TcgImageType | null>;
  remove(guildId: string, assetId: string): Promise<void>;
}

export interface TcgStyleStore {
  list(guildId: string): Promise<TcgStyleView[]>;
  save(guildId: string, fields: TcgStyleFields): Promise<void>;
  removeCard(guildId: string, cardId: string): Promise<void>;
}

const notFound = (what: string) => ({ ok: false as const, status: 404, error: `${what} introuvable` });
const invalid = (error: string) => ({ ok: false as const, status: 400, error });
const OVERLAY_FORMAT = 'Overlay : PNG ou WebP transparent uniquement';

const setFieldsOf = ({ code, name, description, icon, accentColor, boosterPrice, status, sortOrder }: TcgSetView): TcgSetFields => ({
  code,
  name,
  description,
  icon,
  accentColor,
  boosterPrice,
  status,
  sortOrder,
});

const cardFieldsOf = (card: TcgCardView): TcgCardFields => ({
  number: card.number,
  title: card.title,
  subtitle: card.subtitle,
  categoryLabel: card.categoryLabel,
  rarity: card.rarity,
  fullArt: card.fullArt,
  flavorText: card.flavorText,
  quote: card.quote,
  accentColor: card.accentColor,
  artistCredit: card.artistCredit,
  imageAssetId: card.imageAssetId,
  imageFocusY: card.imageFocusY,
  customOverlayAssetId: card.customOverlayAssetId,
  customOverlayHidesText: card.customOverlayHidesText,
});

async function duplicateAs<T>(write: () => Promise<T>, error: string): Promise<TcgResult<T>> {
  try {
    return { ok: true, data: await write() };
  } catch (cause) {
    if (cause instanceof TcgDuplicateError) return { ok: false, status: 409, error };
    throw cause;
  }
}

export class TcgCatalogService {
  constructor(private readonly deps: { catalog: TcgCatalogStore; assets: TcgAssetStore; styles: TcgStyleStore }) {}

  async workshop(guildId: string): Promise<TcgWorkshopView> {
    const [config, sets, styles] = await Promise.all([this.deps.catalog.config(guildId), this.deps.catalog.listSets(guildId), this.deps.styles.list(guildId)]);
    return { config, sets, styles };
  }

  async setCards(guildId: string, setId: string): Promise<TcgResult<TcgSetCardsView>> {
    const set = await this.deps.catalog.findSet(guildId, setId);
    if (!set) return notFound('Série');
    return { ok: true, data: { set, cards: await this.deps.catalog.listCards(guildId, setId) } };
  }

  async createSet(guildId: string, input: unknown): Promise<TcgResult<TcgSetView>> {
    const fields = tcgSetFields(input);
    if (fields.ok === false) return invalid(fields.error);
    return duplicateAs(() => this.deps.catalog.createSet(guildId, fields.value), `Le code ${fields.value.code} est déjà pris`);
  }

  async updateSet(guildId: string, setId: string, input: unknown): Promise<TcgResult<TcgSetView>> {
    const current = await this.deps.catalog.findSet(guildId, setId);
    if (!current) return notFound('Série');
    const fields = tcgSetFields(input, setFieldsOf(current));
    if (fields.ok === false) return invalid(fields.error);
    const updated = await duplicateAs(() => this.deps.catalog.updateSet(guildId, setId, fields.value), `Le code ${fields.value.code} est déjà pris`);
    if (updated.ok === false) return updated;
    return updated.data ? { ok: true, data: updated.data } : notFound('Série');
  }

  async createCard(guildId: string, setId: string, input: unknown): Promise<TcgResult<TcgCardView>> {
    if (!(await this.deps.catalog.findSet(guildId, setId))) return notFound('Série');
    const fields = tcgCardFields(input);
    if (fields.ok === false) return invalid(fields.error);
    const assetsError = await this.cardAssetsError(guildId, fields.value);
    if (assetsError) return invalid(assetsError);
    return duplicateAs(() => this.deps.catalog.createCard(guildId, setId, fields.value), `Le numéro ${fields.value.number} existe déjà dans cette série`);
  }

  async updateCard(guildId: string, cardId: string, input: unknown): Promise<TcgResult<TcgCardView>> {
    const current = await this.deps.catalog.findCard(guildId, cardId);
    if (!current) return notFound('Carte');
    const fields = tcgCardFields(input, cardFieldsOf(current));
    if (fields.ok === false) return invalid(fields.error);
    const assetsError = await this.cardAssetsError(guildId, fields.value);
    if (assetsError) return invalid(assetsError);
    const updated = await duplicateAs(
      () => this.deps.catalog.updateCard(guildId, cardId, fields.value),
      `Le numéro ${fields.value.number} existe déjà dans cette série`,
    );
    if (updated.ok === false) return updated;
    if (!updated.data) return notFound('Carte');
    await this.removeIfOrphan(guildId, current.imageAssetId);
    await this.removeIfOrphan(guildId, current.customOverlayAssetId);
    return { ok: true, data: updated.data };
  }

  async deleteCard(guildId: string, cardId: string): Promise<TcgResult<{ ok: true }>> {
    const current = await this.deps.catalog.findCard(guildId, cardId);
    if (!current || !(await this.deps.catalog.deleteCard(guildId, cardId))) return notFound('Carte');
    await this.deps.styles.removeCard(guildId, cardId);
    await this.removeIfOrphan(guildId, current.imageAssetId);
    await this.removeIfOrphan(guildId, current.customOverlayAssetId);
    return { ok: true, data: { ok: true } };
  }

  async saveOverlay(guildId: string, input: unknown): Promise<TcgResult<TcgWorkshopView>> {
    const fields = tcgOverlayFields(input);
    if (fields.ok === false) return invalid(fields.error);
    if (fields.value.assetId && !(await this.isOverlay(guildId, fields.value.assetId))) return invalid(OVERLAY_FORMAT);
    const saved = await this.deps.catalog.saveOverlay(guildId, fields.value);
    if (!saved) return notFound('Série');
    await this.removeIfOrphan(guildId, saved.previousAssetId);
    return { ok: true, data: await this.workshop(guildId) };
  }

  async saveStyle(guildId: string, input: unknown): Promise<TcgResult<TcgWorkshopView>> {
    const fields = tcgStyleFields(input);
    if (fields.ok === false) return invalid(fields.error);
    const { scope, ownerId } = fields.value;
    if (scope === 'set' && !(await this.deps.catalog.findSet(guildId, ownerId as string))) return notFound('Série');
    if (scope === 'card' && !(await this.deps.catalog.findCard(guildId, ownerId as string))) return notFound('Carte');
    await this.deps.styles.save(guildId, fields.value);
    return { ok: true, data: await this.workshop(guildId) };
  }

  async uploadImage(guildId: string, data: Buffer | null | undefined, kind: TcgAssetKind = 'illustration'): Promise<TcgResult<TcgAssetUploadView>> {
    const check = checkTcgImage(data);
    if (check.ok === false) return check;
    if (kind === 'overlay' && !TCG_OVERLAY_TYPES.includes(check.contentType)) return { ok: false, status: 415, error: OVERLAY_FORMAT };
    const image = data as Buffer;
    const sha256 = createHash('sha256').update(image).digest('hex');
    const id = await this.deps.assets.save(guildId, { data: image, contentType: check.contentType, sha256 });
    return { ok: true, data: { id, url: tcgAssetUrl(id), contentType: check.contentType, byteSize: image.length } };
  }

  private async isOverlay(guildId: string, assetId: string): Promise<boolean> {
    const type = await this.deps.assets.contentType(guildId, assetId);
    return !!type && TCG_OVERLAY_TYPES.includes(type);
  }

  private async cardAssetsError(guildId: string, fields: TcgCardFields): Promise<string | null> {
    if (fields.imageAssetId && !(await this.deps.assets.contentType(guildId, fields.imageAssetId))) return 'Illustration inconnue';
    if (fields.customOverlayAssetId && !(await this.isOverlay(guildId, fields.customOverlayAssetId))) return OVERLAY_FORMAT;
    return null;
  }

  private async removeIfOrphan(guildId: string, assetId: string | null): Promise<void> {
    if (assetId && (await this.deps.catalog.assetReferences(guildId, assetId)) === 0) await this.deps.assets.remove(guildId, assetId);
  }
}
