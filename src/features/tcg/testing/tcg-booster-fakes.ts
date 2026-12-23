import type { TcgBoosterFields } from '../services/tcg-booster.rules';
import type { TcgBoosterStore, TcgPoolCard } from '../services/tcg-booster-catalog.service';
import { tcgPoolRarities, type TcgBoosterView, type TcgConfigInput } from '../tcg.types';
import type { MemoryTcgCatalog } from './tcg-fakes';

let sequence = 0;
const nextBoosterId = () => `bb${String(++sequence).padStart(22, '0')}`;
const stamp = () => new Date().toISOString();

export class MemoryTcgBoosters implements TcgBoosterStore {
  readonly boosters: (TcgBoosterFields & { guildId: string; id: string; createdAt: string; updatedAt: string })[] = [];

  constructor(private readonly catalog: MemoryTcgCatalog) {}

  private view(booster: MemoryTcgBoosters['boosters'][number]): TcgBoosterView {
    const { guildId, ...rest } = structuredClone(booster);
    const pool = this.poolOf(guildId, booster.setIds);
    return { ...rest, poolSize: pool.length, poolRarities: tcgPoolRarities(pool) };
  }

  private poolOf(guildId: string, setIds: readonly string[]): TcgPoolCard[] {
    const published = new Set(this.catalog.sets.filter(set => set.guildId === guildId && setIds.includes(set.id) && set.status !== 'draft').map(set => set.id));
    return this.catalog.cards.filter(card => card.guildId === guildId && published.has(card.setId)).map(card => ({ id: card.id, rarity: card.rarity }));
  }

  async list(guildId: string) {
    return this.boosters.filter(booster => booster.guildId === guildId).map(booster => this.view(booster));
  }

  async find(guildId: string, boosterId: string) {
    const booster = this.boosters.find(candidate => candidate.guildId === guildId && candidate.id === boosterId);
    return booster ? this.view(booster) : null;
  }

  async create(guildId: string, fields: TcgBoosterFields) {
    const booster = { guildId, id: nextBoosterId(), ...structuredClone(fields), createdAt: stamp(), updatedAt: stamp() };
    this.boosters.push(booster);
    return this.view(booster);
  }

  async update(guildId: string, boosterId: string, fields: TcgBoosterFields) {
    const booster = this.boosters.find(candidate => candidate.guildId === guildId && candidate.id === boosterId);
    if (!booster) return null;
    Object.assign(booster, structuredClone(fields), { updatedAt: stamp() });
    return this.view(booster);
  }

  async remove(guildId: string, boosterId: string) {
    const index = this.boosters.findIndex(candidate => candidate.guildId === guildId && candidate.id === boosterId && candidate.status === 'draft');
    if (index < 0) return false;
    this.boosters.splice(index, 1);
    return true;
  }

  async pool(guildId: string, setIds: readonly string[]) {
    return this.poolOf(guildId, setIds);
  }

  async existingSetIds(guildId: string, setIds: readonly string[]) {
    return this.catalog.sets.filter(set => set.guildId === guildId && setIds.includes(set.id)).map(set => set.id);
  }

  async updateConfig(guildId: string, patch: TcgConfigInput) {
    const current = await this.catalog.config(guildId);
    const config = { ...current, ...patch, duplicateFragments: { ...current.duplicateFragments, ...patch.duplicateFragments } };
    this.catalog.configs.set(guildId, config);
    return structuredClone(config);
  }
}
