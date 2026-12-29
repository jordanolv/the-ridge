import type { TcgBoosterView, TcgConfigInput, TcgConfigView, TcgRarity } from '../tcg.types';
import { tcgBoosterFields, tcgConfigFields, tcgGuaranteeError, type TcgBoosterFields } from './tcg-booster.rules';
import type { TcgResult } from './tcg-catalog.service';
import type { TcgOpenableBooster } from './tcg-opening.service';
import type { TcgPurchasableBooster } from './tcg-purchase.service';

export interface TcgPoolCard {
  id: string;
  rarity: TcgRarity;
}

export interface TcgBoosterStore {
  list(guildId: string): Promise<TcgBoosterView[]>;
  find(guildId: string, boosterId: string): Promise<TcgBoosterView | null>;
  create(guildId: string, fields: TcgBoosterFields): Promise<TcgBoosterView>;
  update(guildId: string, boosterId: string, fields: TcgBoosterFields): Promise<TcgBoosterView | null>;
  remove(guildId: string, boosterId: string): Promise<boolean>;
  pool(guildId: string, setIds: readonly string[]): Promise<TcgPoolCard[]>;
  existingSetIds(guildId: string, setIds: readonly string[]): Promise<string[]>;
  updateConfig(guildId: string, patch: TcgConfigInput): Promise<TcgConfigView>;
}

const fieldsOf = ({ name, description, icon, accentColor, kind, status, featured, setIds, price, sortOrder, slots }: TcgBoosterView): TcgBoosterFields => ({
  name,
  description,
  icon,
  accentColor,
  kind,
  status,
  featured,
  setIds,
  price,
  sortOrder,
  slots,
});

export class TcgBoosterCatalogService {
  constructor(private readonly store: TcgBoosterStore) {}

  list(guildId: string): Promise<TcgBoosterView[]> {
    return this.store.list(guildId);
  }

  async create(guildId: string, input: unknown): Promise<TcgResult<TcgBoosterView>> {
    const fields = tcgBoosterFields(input);
    if ('error' in fields) return { ok: false, status: 400, error: fields.error };
    const guarantee = tcgGuaranteeError(fields.value.slots, fields.value.kind);
    if (guarantee) return { ok: false, status: 400, error: guarantee };
    const invalid = await this.check(guildId, fields.value);
    if (invalid) return invalid;
    return { ok: true, data: await this.store.create(guildId, fields.value) };
  }

  async update(guildId: string, boosterId: string, input: unknown): Promise<TcgResult<TcgBoosterView>> {
    const current = await this.store.find(guildId, boosterId);
    if (!current) return { ok: false, status: 404, error: 'Booster introuvable' };
    const fields = tcgBoosterFields(input, fieldsOf(current));
    if ('error' in fields) return { ok: false, status: 400, error: fields.error };
    if (fields.value.status === 'draft' && current.status !== 'draft') {
      return { ok: false, status: 409, error: 'Un booster déjà publié ne repasse pas en brouillon : retirez-le de la vente' };
    }
    if (current.status !== 'draft' && JSON.stringify(fields.value.slots) !== JSON.stringify(current.slots)) {
      return { ok: false, status: 409, error: 'Les taux d’un booster publié sont figés : crée un nouveau booster pour en changer' };
    }
    const frozen = current.status !== 'draft' && fields.value.kind === current.kind;
    const guarantee = frozen ? null : tcgGuaranteeError(fields.value.slots, fields.value.kind);
    if (guarantee) return { ok: false, status: 400, error: guarantee };
    const invalid = await this.check(guildId, fields.value);
    if (invalid) return invalid;
    const updated = await this.store.update(guildId, boosterId, fields.value);
    return updated ? { ok: true, data: updated } : { ok: false, status: 404, error: 'Booster introuvable' };
  }

  async remove(guildId: string, boosterId: string): Promise<TcgResult<{ removed: true }>> {
    const current = await this.store.find(guildId, boosterId);
    if (!current) return { ok: false, status: 404, error: 'Booster introuvable' };
    if (current.status !== 'draft') return { ok: false, status: 409, error: 'Seul un brouillon se supprime : des membres peuvent déjà posséder ce booster' };
    await this.store.remove(guildId, boosterId);
    return { ok: true, data: { removed: true } };
  }

  async updateConfig(guildId: string, input: unknown): Promise<TcgResult<TcgConfigView>> {
    const fields = tcgConfigFields(input);
    if ('error' in fields) return { ok: false, status: 400, error: fields.error };
    return { ok: true, data: await this.store.updateConfig(guildId, fields.value) };
  }

  async openable(guildId: string, boosterId: string): Promise<TcgOpenableBooster | null> {
    const booster = await this.store.find(guildId, boosterId);
    if (!booster || booster.status === 'draft') return null;
    const pool = await this.store.pool(guildId, booster.setIds);
    if (pool.length === 0) return null;
    return { id: booster.id, freeChoice: booster.kind === 'standard' && booster.status === 'active', slots: booster.slots, pool };
  }

  async purchasable(guildId: string, boosterId: string): Promise<TcgPurchasableBooster | null> {
    const booster = await this.store.find(guildId, boosterId);
    if (!booster || booster.status !== 'active' || booster.price === null || booster.poolSize === 0) return null;
    return { id: booster.id, name: booster.name, price: booster.price };
  }

  private async check(guildId: string, fields: TcgBoosterFields): Promise<TcgResult<never> | null> {
    const known = await this.store.existingSetIds(guildId, fields.setIds);
    if (known.length !== fields.setIds.length) return { ok: false, status: 400, error: 'Séries : identifiant inconnu' };
    if (fields.status === 'active' && (await this.store.pool(guildId, fields.setIds)).length === 0) {
      return { ok: false, status: 409, error: 'Aucune carte publiée dans les séries choisies : impossible de mettre ce booster en vente' };
    }
    return null;
  }
}
