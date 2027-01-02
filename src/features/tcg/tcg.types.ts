import type { TcgStyleView } from './tcg-style';

export const TCG_RARITIES = ['common', 'uncommon', 'rare', 'holo', 'epic', 'illustration', 'legendary', 'secret'] as const;
export type TcgRarity = (typeof TCG_RARITIES)[number];

export const TCG_CARD_MODES = ['classic', 'fullArt'] as const;
export type TcgCardMode = (typeof TCG_CARD_MODES)[number];

export const TCG_SET_STATUSES = ['draft', 'active', 'archived'] as const;
export type TcgSetStatus = (typeof TCG_SET_STATUSES)[number];

export const TCG_PH_TIERS = ['sentier', 'falaise', 'sommet'] as const;
export type TcgPeakHuntersTier = (typeof TCG_PH_TIERS)[number];

export const TCG_RARITY_COLORS: Record<TcgRarity, string> = {
  common: '#94A3B8',
  uncommon: '#4ADE80',
  rare: '#38BDF8',
  holo: '#67E8F9',
  epic: '#C084FC',
  illustration: '#F472B6',
  legendary: '#FB923C',
  secret: '#F5C451',
};

export const TCG_RARITY_LABELS: Record<TcgRarity, string> = {
  common: 'Commune',
  uncommon: 'Peu commune',
  rare: 'Rare',
  holo: 'Rare Holo',
  epic: 'Ultra Rare',
  illustration: 'Illustration Rare',
  legendary: 'Illustration Spéciale',
  secret: 'Secrète Or',
};

export const TCG_RARITY_SYMBOLS: Record<TcgRarity, string> = {
  common: '●',
  uncommon: '◆',
  rare: '★',
  holo: '★',
  epic: '★★',
  illustration: '★★',
  legendary: '★★★',
  secret: '👑',
};

export const tcgRarityRank = (rarity: TcgRarity): number => TCG_RARITIES.indexOf(rarity);

export const isHoloRarity = (rarity: TcgRarity): boolean => tcgRarityRank(rarity) >= tcgRarityRank('holo');

export const isOutOfSet = (rarity: TcgRarity): boolean => rarity === 'secret';

export const tcgSetCounts = (cards: readonly { rarity: TcgRarity }[]): { cardCount: number; printedTotal: number } => ({
  cardCount: cards.length,
  printedTotal: cards.filter(card => !isOutOfSet(card.rarity)).length,
});

export const TCG_SET_STATUS_LABELS: Record<TcgSetStatus, string> = {
  draft: 'Brouillon',
  active: 'Active',
  archived: 'Archivée',
};

export const TCG_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
export type TcgImageType = (typeof TCG_IMAGE_TYPES)[number];
export const TCG_OVERLAY_TYPES: readonly TcgImageType[] = ['image/png', 'image/webp'];
export const TCG_IMAGE_MAX_BYTES = 2 * 1024 * 1024;
export const TCG_DEFAULT_FOCUS_Y = 20;

export type TcgAssetKind = 'illustration' | 'overlay';

export const defaultFullArt = (rarity: TcgRarity): boolean => tcgRarityRank(rarity) >= tcgRarityRank('epic');

export const tcgAssetUrl = (assetId: string): string => `/api/tcg/assets/${assetId}`;

export interface TcgOverlaySlot {
  rarity: TcgRarity;
  mode: TcgCardMode;
  assetId: string;
  hideText: boolean;
}

export interface TcgResolvedOverlay {
  assetId: string;
  url: string;
  hideText: boolean;
}

export interface TcgConfigView {
  enabled: boolean;
  transitionDoneAt: string | null;
  boosterPrice: number;
  cardsPerBooster: number;
  weeklyTradeLimit: number;
  fragmentsPerBooster: number;
  shopWeeklyLimit: number | null;
  weeklyFreeBoosters: number;
  voiceFragmentsPerHour: number;
  gameBoosterChance: number;
  duplicateFragments: Record<TcgRarity, number>;
  tradeRarityTolerance: number;
  tradeMinServerDays: number;
  tradeMinAccountDays: number;
  overlays: TcgOverlaySlot[];
}

export const TCG_DEFAULT_DUPLICATE_FRAGMENTS: Record<TcgRarity, number> = {
  common: 1,
  uncommon: 1,
  rare: 2,
  holo: 3,
  epic: 8,
  illustration: 12,
  legendary: 30,
  secret: 50,
};

export interface TcgSetView {
  id: string;
  code: string;
  name: string;
  description: string;
  icon: string;
  accentColor: string;
  boosterPrice: number | null;
  status: TcgSetStatus;
  sortOrder: number;
  overlays: TcgOverlaySlot[];
  cardCount: number;
  printedTotal: number;
  createdAt: string;
  updatedAt: string;
}

export interface TcgCardView {
  id: string;
  setId: string;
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
  imageUrl: string | null;
  imageFocusY: number;
  customOverlayAssetId: string | null;
  customOverlayHidesText: boolean;
  createdAt: string;
  updatedAt: string;
}

export type TcgSetInput = Partial<Pick<TcgSetView, 'code' | 'name' | 'description' | 'icon' | 'accentColor' | 'boosterPrice' | 'status' | 'sortOrder'>>;

export type TcgCardInput = Partial<
  Pick<TcgCardView, 'number' | 'title' | 'subtitle' | 'categoryLabel' | 'rarity' | 'fullArt' | 'flavorText' | 'quote' | 'accentColor' | 'artistCredit' | 'imageAssetId' | 'imageFocusY' | 'customOverlayAssetId' | 'customOverlayHidesText'>
>;

export interface TcgOverlayInput {
  scope: 'global' | string;
  rarity: TcgRarity;
  mode: TcgCardMode;
  assetId: string | null;
  hideText?: boolean;
}

export interface TcgAssetUploadView {
  id: string;
  url: string;
  contentType: TcgImageType;
  byteSize: number;
}

export interface TcgWorkshopView {
  config: TcgConfigView;
  sets: TcgSetView[];
  styles: TcgStyleView[];
}

export interface TcgSetCardsView {
  set: TcgSetView;
  cards: TcgCardView[];
}

export interface TcgConversionRates {
  packs: Record<TcgPeakHuntersTier, number>;
  tickets: Record<TcgPeakHuntersTier, number>;
  cardValue: number;
  fragmentsPerCard: number;
}

export interface TcgTransitionLine {
  count: number;
  money: number;
}

export interface TcgPlayableContent {
  activeSets: number;
  playableCards: number;
  freeChoiceBoosters: number;
}

export interface TcgTransitionPrerequisites extends TcgPlayableContent {
  ready: boolean;
}

export const isTcgPlayable = ({ activeSets, playableCards, freeChoiceBoosters }: TcgPlayableContent): boolean =>
  activeSets > 0 && playableCards > 0 && freeChoiceBoosters > 0;

export interface TcgTransitionPreview {
  enabled: boolean;
  transitionDoneAt: string | null;
  rates: TcgConversionRates;
  membersWithStock: number;
  packs: Record<TcgPeakHuntersTier, TcgTransitionLine>;
  tickets: Record<TcgPeakHuntersTier, TcgTransitionLine>;
  fragments: TcgTransitionLine;
  totalMoney: number;
  transitionBoosters: number;
  prerequisites: TcgTransitionPrerequisites;
}

export interface TcgTransitionFailure {
  userId: string;
  error: string;
}

export interface TcgTransitionResult {
  enabled: boolean;
  processed: number;
  moneyMinted: number;
  boostersCredited: number;
  failures: TcgTransitionFailure[];
}

export const TCG_BOOSTER_KINDS = ['standard', 'exceptional', 'archive'] as const;
export type TcgBoosterKind = (typeof TCG_BOOSTER_KINDS)[number];

export const TCG_BOOSTER_KIND_LABELS: Record<TcgBoosterKind, string> = {
  standard: 'Standard',
  exceptional: 'Exceptionnel',
  archive: 'Archives',
};

export const TCG_BOOSTER_STATUSES = ['draft', 'active', 'retired'] as const;
export type TcgBoosterStatus = (typeof TCG_BOOSTER_STATUSES)[number];

export const TCG_BOOSTER_STATUS_LABELS: Record<TcgBoosterStatus, string> = {
  draft: 'Brouillon',
  active: 'En vente',
  retired: 'Retiré',
};

export const isFreeChoiceBooster = (booster: { kind: TcgBoosterKind; status: TcgBoosterStatus; price: number | null }): boolean =>
  booster.kind === 'standard' && booster.status === 'active' && booster.price !== null;

export const TCG_BOOSTER_CARDS = 5;
export const TCG_SWITCH_CACHE_MS = 10_000;

export const TCG_GUARANTEE_CAP: TcgRarity = 'rare';
export const TCG_SLOT_WEIGHT_MAX = 1_000_000;

export interface TcgRarityWeight {
  rarity: TcgRarity;
  weight: number;
}

export interface TcgBoosterSlot {
  weights: TcgRarityWeight[];
}

const slot = (weights: Partial<Record<TcgRarity, number>>): TcgBoosterSlot => ({
  weights: TCG_RARITIES.flatMap(rarity => (weights[rarity] ? [{ rarity, weight: weights[rarity]! }] : [])),
});

export const defaultTcgBoosterSlots = (): TcgBoosterSlot[] => [
  slot({ common: 70, uncommon: 30 }),
  slot({ common: 70, uncommon: 30 }),
  slot({ common: 70, uncommon: 30 }),
  slot({ uncommon: 30, rare: 70 }),
  slot({ uncommon: 3000, rare: 2408, holo: 3333, epic: 667, illustration: 400, legendary: 125, secret: 67 }),
];

export function guaranteedTcgSlot(slots: readonly TcgBoosterSlot[], kind: TcgBoosterKind): number {
  if (kind === 'exceptional') return -1;
  const floor = tcgRarityRank(TCG_GUARANTEE_CAP);
  return slots.findIndex(slot => slot.weights.every(({ rarity }) => tcgRarityRank(rarity) >= floor));
}

export const tcgPoolRarities = (cards: readonly { rarity: TcgRarity }[]): TcgRarity[] => {
  const present = new Set(cards.map(card => card.rarity));
  return TCG_RARITIES.filter(rarity => present.has(rarity));
};

/** Une rareté absente du contenu retombe sur la plus proche en dessous, sinon au-dessus. */
export function availableRarity(wanted: TcgRarity, present: ReadonlySet<TcgRarity>): TcgRarity | null {
  const rank = tcgRarityRank(wanted);
  for (let index = rank; index >= 0; index--) if (present.has(TCG_RARITIES[index])) return TCG_RARITIES[index];
  for (let index = rank + 1; index < TCG_RARITIES.length; index++) if (present.has(TCG_RARITIES[index])) return TCG_RARITIES[index];
  return null;
}

export function effectiveTcgSlot(slotConfig: TcgBoosterSlot, present: readonly TcgRarity[]): TcgBoosterSlot {
  const available = new Set(present);
  const merged = new Map<TcgRarity, number>();
  for (const { rarity, weight } of slotConfig.weights) {
    const actual = availableRarity(rarity, available);
    if (actual) merged.set(actual, (merged.get(actual) ?? 0) + weight);
  }
  return { weights: TCG_RARITIES.flatMap(rarity => (merged.has(rarity) ? [{ rarity, weight: merged.get(rarity)! }] : [])) };
}

export function tcgSlotOdds(slotConfig: TcgBoosterSlot): Partial<Record<TcgRarity, number>> {
  const total = slotConfig.weights.reduce((sum, { weight }) => sum + weight, 0);
  if (total <= 0) return {};
  return Object.fromEntries(slotConfig.weights.map(({ rarity, weight }) => [rarity, weight / total]));
}

export interface TcgBoosterView {
  id: string;
  name: string;
  description: string;
  icon: string;
  accentColor: string;
  kind: TcgBoosterKind;
  status: TcgBoosterStatus;
  featured: boolean;
  setIds: string[];
  price: number | null;
  sortOrder: number;
  slots: TcgBoosterSlot[];
  poolSize: number;
  poolRarities: TcgRarity[];
  createdAt: string;
  updatedAt: string;
}

export type TcgBoosterInput = Partial<Pick<TcgBoosterView, 'name' | 'description' | 'icon' | 'accentColor' | 'kind' | 'status' | 'featured' | 'setIds' | 'price' | 'sortOrder' | 'slots'>>;

export interface TcgConfigInput {
  shopWeeklyLimit?: number | null;
  weeklyFreeBoosters?: number;
  voiceFragmentsPerHour?: number;
  fragmentsPerBooster?: number;
  gameBoosterChance?: number;
  duplicateFragments?: Partial<Record<TcgRarity, number>>;
  weeklyTradeLimit?: number;
  tradeRarityTolerance?: number;
  tradeMinServerDays?: number;
  tradeMinAccountDays?: number;
}

export type TcgPurchaseFailure = 'disabled' | 'closed' | 'booster' | 'quantity' | 'limit' | 'funds' | 'conflict' | 'busy';
export type TcgOpenFailure = 'disabled' | 'booster' | 'no-booster' | 'expired' | 'conflict' | 'busy';

export interface TcgCardSetView {
  code: string;
  name: string;
  icon: string;
  printedTotal: number;
}

export interface TcgDisplayCard {
  card: TcgCardView;
  set: TcgCardSetView;
  overlay: TcgResolvedOverlay | null;
  css: string | null;
}

export interface TcgRevealedCard extends TcgDisplayCard {
  isNew: boolean;
}

export interface TcgShopBooster {
  id: string;
  name: string;
  description: string;
  icon: string;
  accentColor: string;
  kind: TcgBoosterKind;
  featured: boolean;
  forSale: boolean;
  openable: boolean;
  freeChoice: boolean;
  price: number | null;
  slots: TcgBoosterSlot[];
  sets: { code: string; name: string }[];
  owned: number;
}

export interface TcgPlayerSummary {
  enabled: boolean;
  shopOpen: boolean;
  balance: number;
  weeklyLimit: number | null;
  boughtThisWeek: number;
  maxQuantity: number;
  boosters: TcgShopBooster[];
  transitionBoosters: number;
  fragments: number;
  fragmentsPerBooster: number;
  weekly: { boosters: number; claimable: boolean };
  duplicates: { cards: number; fragments: number };
  collection: { owned: number; total: number };
}

export type TcgWeeklyResult =
  | { ok: true; boosters: number; summary: TcgPlayerSummary | null }
  | { ok: false; reason: 'disabled' | 'off' | 'already'; summary: TcgPlayerSummary | null };

export type TcgRecycleView =
  | { ok: true; cards: number; fragmentsGained: number; boostersGained: number; summary: TcgPlayerSummary | null }
  | { ok: false; reason: 'disabled'; summary: TcgPlayerSummary | null };

export type TcgBuyResult =
  | { ok: true; replayed: boolean; quantity: number; total: number; summary: TcgPlayerSummary | null }
  | { ok: false; reason: TcgPurchaseFailure; summary: TcgPlayerSummary | null };

export interface TcgOpeningView {
  openingId: string;
  replayed: boolean;
  booster: { name: string; icon: string; accentColor: string };
  cards: TcgRevealedCard[];
}

export type TcgOpenResult =
  | { ok: true; opening: TcgOpeningView; summary: TcgPlayerSummary | null }
  | { ok: false; reason: TcgOpenFailure; summary: TcgPlayerSummary | null };

export const TCG_UNTRADEABLE_RARITIES: readonly TcgRarity[] = ['secret'];
export const TCG_TRADE_MAX_CARDS = 3;
export const TCG_TRADE_MAX_PENDING = 5;
export const TCG_TRADE_TTL_MS = 72 * 3_600_000;

export const isTcgTradeable = (rarity: TcgRarity) => !TCG_UNTRADEABLE_RARITIES.includes(rarity);

export type TcgTradeStatus = 'pending' | 'accepting' | 'failing' | 'completed' | 'refused' | 'cancelled' | 'countered' | 'expired' | 'failed' | 'blocked';

export const TCG_OPEN_TRADE_STATUSES: readonly TcgTradeStatus[] = ['pending', 'accepting', 'failing'];

export type TcgTradeGuard =
  | 'proposer-not-member'
  | 'target-not-member'
  | 'proposer-new-member'
  | 'target-new-member'
  | 'proposer-new-account'
  | 'target-new-account';

export type TcgTradeFailure =
  | 'disabled'
  | 'self'
  | 'cards'
  | 'untradeable'
  | 'unequal'
  | 'guard'
  | 'missing'
  | 'unavailable'
  | 'too-many'
  | 'limit'
  | 'trade'
  | 'expired'
  | 'busy';

export interface TcgTradeMember {
  id: string;
  displayName: string;
}

export interface TcgTradeView {
  id: string;
  from: TcgTradeMember;
  to: TcgTradeMember;
  offered: TcgDisplayCard[];
  requested: TcgDisplayCard[];
  status: TcgTradeStatus;
  failure: string | null;
  parentTradeId: string | null;
  createdAt: string;
  expiresAt: string;
  resolvedAt: string | null;
}

export interface TcgTradeRulesView {
  tolerance: number;
  maxCards: number;
  weeklyLimit: number;
  completedThisWeek: number;
  minServerDays: number;
  minAccountDays: number;
}

export interface TcgPendingTradesView {
  incoming: number;
}

export interface TcgTradesView {
  enabled: boolean;
  incoming: TcgTradeView[];
  outgoing: TcgTradeView[];
  history: TcgTradeView[];
  rules: TcgTradeRulesView;
}

export type TcgTradeResult =
  | { ok: true; trade: TcgTradeView; replayed: boolean }
  | { ok: false; reason: TcgTradeFailure; guard?: TcgTradeGuard };

export interface TcgAlbumCard {
  id: string;
  number: number;
  rarity: TcgRarity;
  count: number;
  tradeable: number;
  spare: number;
  display: TcgDisplayCard | null;
}

export interface TcgAlbumSet {
  id: string;
  code: string;
  name: string;
  icon: string;
  printedTotal: number;
  owned: number;
  total: number;
  cards: TcgAlbumCard[];
}

export interface TcgAlbumView {
  enabled: boolean;
  owner: TcgTradeMember & { self: boolean };
  notice: 'member-unavailable' | null;
  trade: { tolerance: number; maxCards: number };
  recycle: { fragments: Record<TcgRarity, number>; perBooster: number };
  sets: TcgAlbumSet[];
}

export interface TcgTradeLogEntry {
  id: string;
  from: TcgTradeMember;
  to: TcgTradeMember;
  offered: { title: string; rarity: TcgRarity; label: string }[];
  requested: { title: string; rarity: TcgRarity; label: string }[];
  status: TcgTradeStatus;
  failure: string | null;
  createdAt: string;
  resolvedAt: string | null;
}
