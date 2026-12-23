import { resolveTcgFrame, type TcgStyleView } from '../tcg-style';
import { effectiveTcgSlot } from '../tcg.types';
import type {
  TcgBoosterView,
  TcgCardView,
  TcgConfigView,
  TcgDisplayCard,
  TcgPlayerSummary,
  TcgRevealedCard,
  TcgSetView,
  TcgRarity,
  TcgShopBooster,
} from '../tcg.types';
import { TCG_MAX_PURCHASE_QUANTITY } from './tcg-purchase.service';
import { planRecycle, tcgWeeklyReceipt } from './tcg-rewards.rules';

export interface TcgInventoryView {
  boosters: { boosterId: string; count: number }[];
  transitionBoosters: number;
  fragments: number;
  cards: { cardId: string; count: number }[];
}

export interface TcgPlayerDeps {
  config(guildId: string): Promise<TcgConfigView>;
  boosters(guildId: string): Promise<TcgBoosterView[]>;
  sets(guildId: string): Promise<TcgSetView[]>;
  styles(guildId: string): Promise<TcgStyleView[]>;
  cards(guildId: string, cardIds: readonly string[]): Promise<TcgCardView[]>;
  inventory(guildId: string, userId: string): Promise<TcgInventoryView>;
  balance(userId: string): Promise<number>;
  shopOpen(): Promise<boolean>;
  boughtThisWeek(guildId: string, userId: string, weekKey: string): Promise<number>;
  weekKey(now: Date): string;
  hasReceipt(guildId: string, userId: string, receipt: string): Promise<boolean>;
  reservedCards(guildId: string, userId: string): Promise<Map<string, number>>;
  now(): number;
}

const isShown = (booster: TcgBoosterView, owned: number) => booster.status !== 'draft' && (owned > 0 || (booster.status === 'active' && booster.poolSize > 0));

export function shopBoosters(boosters: readonly TcgBoosterView[], sets: readonly TcgSetView[], inventory: TcgInventoryView): TcgShopBooster[] {
  const owned = new Map(inventory.boosters.map(stock => [stock.boosterId, stock.count]));
  const setsById = new Map(sets.map(set => [set.id, set]));
  return boosters
    .filter(booster => isShown(booster, owned.get(booster.id) ?? 0))
    .map(booster => ({
      id: booster.id,
      name: booster.name,
      description: booster.description,
      icon: booster.icon,
      accentColor: booster.accentColor,
      kind: booster.kind,
      featured: booster.featured,
      forSale: booster.status === 'active' && booster.price !== null && booster.poolSize > 0,
      freeChoice: booster.kind === 'standard' && booster.status === 'active' && booster.poolSize > 0,
      openable: booster.poolSize > 0,
      price: booster.price,
      slots: booster.slots.map(slot => effectiveTcgSlot(slot, booster.poolRarities)),
      sets: booster.setIds.flatMap(id => {
        const set = setsById.get(id);
        return set && set.status !== 'draft' ? [{ code: set.code, name: set.name }] : [];
      }),
      owned: owned.get(booster.id) ?? 0,
    }))
    .sort((a, b) => Number(b.featured) - Number(a.featured));
}

export function duplicatesOf(
  owned: readonly { cardId: string; count: number }[],
  cards: readonly TcgCardView[],
  reserved: ReadonlyMap<string, number>,
  values: Record<TcgRarity, number>,
): { cards: number; fragments: number } {
  const rarities = new Map(cards.map(card => [card.id, card.rarity]));
  const { cards: count, fragments } = planRecycle(owned, cardId => rarities.get(cardId), reserved, values);
  return { cards: count, fragments };
}

export function displayCards(cards: readonly TcgCardView[], sets: readonly TcgSetView[], config: TcgConfigView, styles: readonly TcgStyleView[]): Map<string, TcgDisplayCard> {
  const setsById = new Map(sets.map(set => [set.id, set]));
  const displays = new Map<string, TcgDisplayCard>();
  for (const card of cards) {
    const set = setsById.get(card.setId);
    if (!set) continue;
    const frame = resolveTcgFrame(card, set.overlays, config.overlays, [...styles]);
    displays.set(card.id, {
      card,
      set: { code: set.code, name: set.name, icon: set.icon, printedTotal: set.printedTotal },
      overlay: frame.overlay,
      css: frame.style?.css ?? null,
    });
  }
  return displays;
}

export class TcgPlayerService {
  constructor(private readonly deps: TcgPlayerDeps) {}

  async summary(guildId: string, userId: string): Promise<TcgPlayerSummary> {
    const weekKey = this.deps.weekKey(new Date(this.deps.now()));
    const [config, boosters, sets, inventory, balance, shopOpen, boughtThisWeek, weeklyClaimed, reserved] = await Promise.all([
      this.deps.config(guildId),
      this.deps.boosters(guildId),
      this.deps.sets(guildId),
      this.deps.inventory(guildId, userId),
      this.deps.balance(userId),
      this.deps.shopOpen(),
      this.deps.boughtThisWeek(guildId, userId, weekKey),
      this.deps.hasReceipt(guildId, userId, tcgWeeklyReceipt(weekKey)),
      this.deps.reservedCards(guildId, userId),
    ]);
    const published = sets.filter(set => set.status !== 'draft');
    const publishedIds = new Set(published.map(set => set.id));
    const ownedCards = await this.deps.cards(guildId, inventory.cards.map(card => card.cardId));
    return {
      enabled: config.enabled,
      shopOpen,
      balance,
      weeklyLimit: config.shopWeeklyLimit,
      boughtThisWeek: config.shopWeeklyLimit === null ? 0 : boughtThisWeek,
      maxQuantity: TCG_MAX_PURCHASE_QUANTITY,
      boosters: shopBoosters(boosters, sets, inventory),
      transitionBoosters: inventory.transitionBoosters,
      fragments: inventory.fragments,
      fragmentsPerBooster: config.fragmentsPerBooster,
      weekly: { boosters: config.weeklyFreeBoosters, claimable: config.enabled && config.weeklyFreeBoosters > 0 && !weeklyClaimed },
      duplicates: duplicatesOf(inventory.cards, ownedCards, reserved, config.duplicateFragments),
      collection: {
        owned: ownedCards.filter(card => publishedIds.has(card.setId)).length,
        total: published.reduce((sum, set) => sum + set.cardCount, 0),
      },
    };
  }

  async revealed(guildId: string, drawn: readonly { cardId: string; isNew: boolean }[]): Promise<TcgRevealedCard[]> {
    const displays = await this.displays(guildId, drawn.map(card => card.cardId));
    return drawn.flatMap(({ cardId, isNew }) => {
      const display = displays.get(cardId);
      return display ? [{ ...display, isNew }] : [];
    });
  }

  async displays(guildId: string, cardIds: readonly string[]): Promise<Map<string, TcgDisplayCard>> {
    const [config, sets, styles, cards] = await Promise.all([
      this.deps.config(guildId),
      this.deps.sets(guildId),
      this.deps.styles(guildId),
      this.deps.cards(guildId, [...new Set(cardIds)]),
    ]);
    return displayCards(cards, sets, config, styles);
  }
}
