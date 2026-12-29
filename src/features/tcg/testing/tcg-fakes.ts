import { TcgBoosterCatalogService } from '../services/tcg-booster-catalog.service';
import { MemoryTcgBoosters } from './tcg-booster-fakes';
import { TcgCatalogService, TcgDuplicateError, type TcgAssetStore, type TcgCatalogStore, type TcgStoredAsset, type TcgStyleStore } from '../services/tcg-catalog.service';
import type { TcgCardFields, TcgOverlayFields, TcgSetFields, TcgStyleFields } from '../services/tcg-catalog.rules';
import type { TcgStyleView } from '../tcg-style';
import { tcgConversionRates } from '../services/tcg-transition.rates';
import { TcgTransitionService, type TcgFrozenStock, type TcgMemberStock, type TcgTransitionDeps } from '../services/tcg-transition.service';
import { TCG_DEFAULT_DUPLICATE_FRAGMENTS, tcgAssetUrl, type TcgCardView, type TcgConfigView, type TcgImageType, type TcgOverlaySlot, type TcgSetView, type TcgTransitionResult } from '../tcg.types';
import { TcgIllustrationStudioService } from '../services/tcg-illustration-studio.service';
import { FakeIllustrationProvider, fakeIllustrationImages, MemoryIllustrationCards, MemoryTcgIllustrationStore } from './tcg-illustration-fakes';

export const TCG_GUILD = 'guild-tcg';

export const SHOP_RATES = tcgConversionRates({
  packPrices: { sentier: 15, falaise: 25, sommet: 45 },
  packCards: { sentier: 3, falaise: 5, sommet: 5 },
  fragmentsPerCard: 20,
});

let sequence = 0;
const nextId = () => (++sequence).toString(16).padStart(24, '0');
const stamp = () => new Date('2026-12-21T12:00:00Z').toISOString();

export class MemoryTcgCatalog implements TcgCatalogStore {
  readonly configs = new Map<string, TcgConfigView>();
  readonly sets: (TcgSetView & { guildId: string })[] = [];
  readonly cards: (TcgCardView & { guildId: string })[] = [];

  async config(guildId: string): Promise<TcgConfigView> {
    return structuredClone(
      this.configs.get(guildId) ?? {
        enabled: false,
        transitionDoneAt: null,
        boosterPrice: 25,
        cardsPerBooster: 5,
        weeklyTradeLimit: 0,
        fragmentsPerBooster: 20,
        shopWeeklyLimit: null,
        weeklyFreeBoosters: 1,
        voiceFragmentsPerHour: 4,
        gameBoosterChance: 10,
        duplicateFragments: { ...TCG_DEFAULT_DUPLICATE_FRAGMENTS },
        tradeRarityTolerance: 0,
        tradeMinServerDays: 14,
        tradeMinAccountDays: 30,
        overlays: [],
      },
    );
  }

  readonly started = new Map<string, Date>();

  async markStarted(guildId: string, at: Date): Promise<void> {
    if (!this.started.has(guildId)) this.started.set(guildId, at);
  }

  async markEnabled(guildId: string, at: Date): Promise<void> {
    this.configs.set(guildId, { ...(await this.config(guildId)), enabled: true, transitionDoneAt: at.toISOString() });
  }

  async playable(guildId: string): Promise<{ activeSets: number; playableCards: number }> {
    const counts = this.sets
      .filter(set => set.guildId === guildId && set.status === 'active')
      .map(set => this.cards.filter(card => card.setId === set.id).length)
      .filter(count => count > 0);
    return { activeSets: counts.length, playableCards: counts.reduce((total, count) => total + count, 0) };
  }

  private withCount(set: TcgSetView & { guildId: string }): TcgSetView {
    const { guildId: _guildId, ...view } = set;
    const cards = this.cards.filter(card => card.setId === set.id);
    return { ...structuredClone(view), cardCount: cards.length, printedTotal: cards.filter(card => card.rarity !== 'secret').length };
  }

  private cardView(card: TcgCardView & { guildId: string }): TcgCardView {
    const { guildId: _guildId, ...view } = card;
    return structuredClone(view);
  }

  async listSets(guildId: string): Promise<TcgSetView[]> {
    return this.sets.filter(set => set.guildId === guildId).map(set => this.withCount(set));
  }

  async findSet(guildId: string, setId: string): Promise<TcgSetView | null> {
    const set = this.sets.find(candidate => candidate.guildId === guildId && candidate.id === setId);
    return set ? this.withCount(set) : null;
  }

  async createSet(guildId: string, fields: TcgSetFields): Promise<TcgSetView> {
    if (this.sets.some(set => set.guildId === guildId && set.code === fields.code)) throw new TcgDuplicateError();
    const set = { guildId, id: nextId(), ...fields, overlays: [] as TcgOverlaySlot[], cardCount: 0, printedTotal: 0, createdAt: stamp(), updatedAt: stamp() };
    this.sets.push(set);
    return this.withCount(set);
  }

  async updateSet(guildId: string, setId: string, fields: TcgSetFields): Promise<TcgSetView | null> {
    const set = this.sets.find(candidate => candidate.guildId === guildId && candidate.id === setId);
    if (!set) return null;
    if (this.sets.some(other => other !== set && other.guildId === guildId && other.code === fields.code)) throw new TcgDuplicateError();
    Object.assign(set, fields);
    return this.withCount(set);
  }

  async listCards(guildId: string, setId: string): Promise<TcgCardView[]> {
    return this.cards
      .filter(card => card.guildId === guildId && card.setId === setId)
      .sort((a, b) => a.number - b.number)
      .map(card => this.cardView(card));
  }

  async findCard(guildId: string, cardId: string): Promise<TcgCardView | null> {
    const card = this.cards.find(candidate => candidate.guildId === guildId && candidate.id === cardId);
    return card ? this.cardView(card) : null;
  }

  async createCard(guildId: string, setId: string, fields: TcgCardFields): Promise<TcgCardView> {
    if (this.cards.some(card => card.setId === setId && card.number === fields.number)) throw new TcgDuplicateError();
    const card = { guildId, id: nextId(), setId, ...fields, imageUrl: fields.imageAssetId ? tcgAssetUrl(fields.imageAssetId) : null, createdAt: stamp(), updatedAt: stamp() };
    this.cards.push(card);
    return this.cardView(card);
  }

  async updateCard(guildId: string, cardId: string, fields: TcgCardFields): Promise<TcgCardView | null> {
    const card = this.cards.find(candidate => candidate.guildId === guildId && candidate.id === cardId);
    if (!card) return null;
    if (this.cards.some(other => other !== card && other.setId === card.setId && other.number === fields.number)) throw new TcgDuplicateError();
    Object.assign(card, fields, { imageUrl: fields.imageAssetId ? tcgAssetUrl(fields.imageAssetId) : null });
    return this.cardView(card);
  }

  async deleteCard(guildId: string, cardId: string): Promise<boolean> {
    const index = this.cards.findIndex(card => card.guildId === guildId && card.id === cardId);
    if (index < 0) return false;
    this.cards.splice(index, 1);
    return true;
  }

  async saveOverlay(guildId: string, { scope, rarity, mode, assetId, hideText }: TcgOverlayFields): Promise<{ previousAssetId: string | null } | false> {
    let owner: { overlays: TcgOverlaySlot[] } | undefined;
    if (scope === 'global') {
      const config = await this.config(guildId);
      this.configs.set(guildId, config);
      owner = config;
    } else {
      owner = this.sets.find(set => set.guildId === guildId && set.id === scope.setId);
    }
    if (!owner) return false;
    const previousAssetId = owner.overlays.find(slot => slot.rarity === rarity && slot.mode === mode)?.assetId ?? null;
    owner.overlays = owner.overlays.filter(slot => slot.rarity !== rarity || slot.mode !== mode);
    if (assetId) owner.overlays.push({ rarity, mode, assetId, hideText });
    return { previousAssetId };
  }

  async assetReferences(guildId: string, assetId: string): Promise<number> {
    const cards = this.cards.filter(card => card.guildId === guildId && (card.imageAssetId === assetId || card.customOverlayAssetId === assetId)).length;
    const sets = this.sets.filter(set => set.guildId === guildId && set.overlays.some(slot => slot.assetId === assetId)).length;
    const global = (this.configs.get(guildId)?.overlays ?? []).some(slot => slot.assetId === assetId) ? 1 : 0;
    return cards + sets + global;
  }
}

export class MemoryTcgAssets implements TcgAssetStore {
  readonly assets = new Map<string, TcgStoredAsset & { guildId: string }>();

  async save(guildId: string, asset: TcgStoredAsset): Promise<string> {
    const id = nextId();
    this.assets.set(id, { guildId, ...asset });
    return id;
  }

  async contentType(guildId: string, assetId: string): Promise<TcgImageType | null> {
    const asset = this.assets.get(assetId);
    return asset?.guildId === guildId ? asset.contentType : null;
  }

  async remove(guildId: string, assetId: string): Promise<void> {
    if (this.assets.get(assetId)?.guildId === guildId) this.assets.delete(assetId);
  }
}

export class MemoryTcgStyles implements TcgStyleStore {
  readonly styles: (TcgStyleView & { guildId: string })[] = [];

  async list(guildId: string): Promise<TcgStyleView[]> {
    return this.styles.filter(style => style.guildId === guildId).map(({ guildId: _guildId, ...view }) => structuredClone(view));
  }

  async save(guildId: string, { css, ...slot }: TcgStyleFields): Promise<void> {
    const index = this.styles.findIndex(
      style => style.guildId === guildId && style.scope === slot.scope && style.ownerId === slot.ownerId && style.rarity === slot.rarity && style.mode === slot.mode,
    );
    if (index >= 0) this.styles.splice(index, 1);
    if (css !== null) this.styles.push({ guildId, ...slot, css, updatedAt: stamp() });
  }

  async removeCard(guildId: string, cardId: string): Promise<void> {
    for (let index = this.styles.length - 1; index >= 0; index--) {
      const style = this.styles[index];
      if (style.guildId === guildId && style.scope === 'card' && style.ownerId === cardId) this.styles.splice(index, 1);
    }
  }
}

export interface MemoryPeakHuntersMember {
  userId: string;
  packs: { sentier: number; falaise: number; sommet: number };
  tickets: { sentier: number; falaise: number; sommet: number };
  fragments: number;
  mountains: string[];
  conversions: Map<string, TcgFrozenStock>;
}

export const phMember = (userId: string, stock: Partial<Omit<MemoryPeakHuntersMember, 'userId' | 'conversions'>> = {}): MemoryPeakHuntersMember => ({
  userId,
  packs: { sentier: 0, falaise: 0, sommet: 0, ...stock.packs },
  tickets: { sentier: 0, falaise: 0, sommet: 0, ...stock.tickets },
  fragments: stock.fragments ?? 0,
  mountains: stock.mountains ?? [],
  conversions: new Map(),
});

const stockOf = (member: MemoryPeakHuntersMember): TcgFrozenStock => ({
  packs: { ...member.packs },
  tickets: { ...member.tickets },
  fragments: member.fragments,
  mountains: member.mountains.length,
});

const snapshot = (member: MemoryPeakHuntersMember, receipt: string): TcgMemberStock => ({
  userId: member.userId,
  ...stockOf(member),
  converted: structuredClone(member.conversions.get(receipt) ?? null),
});

export class MemoryTcgTransitionWorld {
  readonly catalog = new MemoryTcgCatalog();
  readonly styles = new MemoryTcgStyles();
  readonly members = new Map<string, MemoryPeakHuntersMember>();
  readonly balances = new Map<string, number>();
  readonly mintReceipts = new Map<string, Set<string>>();
  readonly economyLogs: { userId: string; amount: number; receipt: string }[] = [];
  readonly boosters = new Map<string, number>();
  readonly boosterReceipts = new Map<string, Set<string>>();
  readonly logs: TcgTransitionResult[] = [];
  failMintFor = new Set<string>();
  freeChoiceBoosters = 0;

  addMember(member: MemoryPeakHuntersMember): void {
    this.members.set(member.userId, member);
  }

  deps(): TcgTransitionDeps {
    return {
      config: {
        get: guildId => this.catalog.config(guildId),
        markEnabled: (guildId, at) => this.catalog.markEnabled(guildId, at),
        markStarted: (guildId, at) => this.catalog.markStarted(guildId, at),
      },
      waitForPeakHuntersCutoff: async () => {},
      playable: async guildId => ({ ...(await this.catalog.playable(guildId)), freeChoiceBoosters: this.freeChoiceBoosters }),
      rates: () => SHOP_RATES,
      stocks: {
        list: async receipt =>
          [...this.members.values()]
            .filter(member => {
              const stock = stockOf(member);
              const hasStock = stock.fragments > 0 || Object.values(stock.packs).some(Boolean) || Object.values(stock.tickets).some(Boolean);
              return hasStock || stock.mountains > 0 || member.conversions.has(receipt);
            })
            .map(member => snapshot(member, receipt)),
        convertOnce: async (userId, receipt) => {
          const member = this.members.get(userId);
          if (!member) return null;
          const frozen = member.conversions.get(receipt);
          if (frozen) return structuredClone(frozen);
          const stock = stockOf(member);
          member.conversions.set(receipt, stock);
          member.packs = { sentier: 0, falaise: 0, sommet: 0 };
          member.tickets = { sentier: 0, falaise: 0, sommet: 0 };
          member.fragments = 0;
          return structuredClone(stock);
        },
      },
      mintOnce: async (userId, amount, _reason, receipt) => {
        if (this.failMintFor.has(userId)) throw new Error('Mongo indisponible');
        const receipts = this.mintReceipts.get(userId) ?? new Set<string>();
        if (receipts.has(receipt)) return;
        receipts.add(receipt);
        this.mintReceipts.set(userId, receipts);
        this.balances.set(userId, (this.balances.get(userId) ?? 0) + amount);
        this.economyLogs.push({ userId, amount, receipt });
      },
      creditTransitionBooster: async (_guildId, userId, receipt) => {
        const receipts = this.boosterReceipts.get(userId) ?? new Set<string>();
        if (receipts.has(receipt)) return;
        receipts.add(receipt);
        this.boosterReceipts.set(userId, receipts);
        this.boosters.set(userId, (this.boosters.get(userId) ?? 0) + 1);
      },
      log: async result => {
        this.logs.push(result);
      },
      now: () => new Date('2026-12-21T12:00:00Z'),
    };
  }

  service(): TcgTransitionService {
    return new TcgTransitionService(this.deps());
  }

  async seedPlayableSet(guildId = TCG_GUILD): Promise<void> {
    const set = await this.catalog.createSet(guildId, {
      code: 'TRG',
      name: 'The Ridge',
      description: '',
      icon: '🏔️',
      accentColor: '#F5C451',
      boosterPrice: null,
      status: 'active',
      sortOrder: 0,
    });
    await this.catalog.createCard(guildId, set.id, {
      number: 1,
      title: 'Le Camp',
      subtitle: null,
      categoryLabel: 'REF',
      rarity: 'rare',
      fullArt: false,
      flavorText: '',
      quote: null,
      accentColor: null,
      artistCredit: null,
      imageAssetId: null,
      imageFocusY: 20,
      customOverlayAssetId: null,
      customOverlayHidesText: false,
    });
    this.freeChoiceBoosters = 1;
  }
}

export function fakeTcgAdminServices(guildId: string | null = TCG_GUILD) {
  const world = new MemoryTcgTransitionWorld();
  const illustrations = fakeIllustrationStudio();
  return {
    world,
    illustrations,
    deps: {
      illustrations: illustrations.studio,
      guildId: () => guildId,
      catalog: new TcgCatalogService({ catalog: world.catalog, assets: new MemoryTcgAssets(), styles: world.styles }),
      transition: world.service(),
      boosters: new TcgBoosterCatalogService(new MemoryTcgBoosters(world.catalog)),
      tradeLog: async () => [],
    },
  };
}

export function fakeIllustrationStudio() {
  const store = new MemoryTcgIllustrationStore();
  const provider = new FakeIllustrationProvider();
  const cards = new MemoryIllustrationCards();
  const studio = new TcgIllustrationStudioService({ store, provider, images: fakeIllustrationImages, cards, now: () => new Date(), warn: async () => undefined });
  return { store, provider, cards, studio };
}
