export const TCG_RARITIES = ['common', 'rare', 'epic', 'legendary'] as const;
export type TcgRarity = (typeof TCG_RARITIES)[number];

export const TCG_CARD_MODES = ['classic', 'fullArt'] as const;
export type TcgCardMode = (typeof TCG_CARD_MODES)[number];

export const TCG_SET_STATUSES = ['draft', 'active', 'archived'] as const;
export type TcgSetStatus = (typeof TCG_SET_STATUSES)[number];

export const TCG_PH_TIERS = ['sentier', 'falaise', 'sommet'] as const;
export type TcgPeakHuntersTier = (typeof TCG_PH_TIERS)[number];

export const TCG_RARITY_COLORS: Record<TcgRarity, string> = {
  common: '#94A3B8',
  rare: '#38BDF8',
  epic: '#C084FC',
  legendary: '#F5C451',
};

export const TCG_RARITY_LABELS: Record<TcgRarity, string> = {
  common: 'Commune',
  rare: 'Rare',
  epic: 'Épique',
  legendary: 'Légendaire',
};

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

export const defaultFullArt = (rarity: TcgRarity): boolean => rarity === 'epic' || rarity === 'legendary';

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

const slotFor = (slots: readonly TcgOverlaySlot[] | undefined, rarity: TcgRarity, mode: TcgCardMode) =>
  slots?.find(slot => slot.rarity === rarity && slot.mode === mode);

export function resolveTcgOverlay(
  card: Pick<TcgCardView, 'rarity' | 'fullArt' | 'customOverlayAssetId' | 'customOverlayHidesText'>,
  setSlots?: readonly TcgOverlaySlot[],
  globalSlots?: readonly TcgOverlaySlot[],
): TcgResolvedOverlay | null {
  if (card.customOverlayAssetId) {
    return { assetId: card.customOverlayAssetId, url: tcgAssetUrl(card.customOverlayAssetId), hideText: card.customOverlayHidesText };
  }
  const mode: TcgCardMode = card.fullArt ? 'fullArt' : 'classic';
  const slot = slotFor(setSlots, card.rarity, mode) ?? slotFor(globalSlots, card.rarity, mode);
  return slot ? { assetId: slot.assetId, url: tcgAssetUrl(slot.assetId), hideText: slot.hideText } : null;
}

export interface TcgConfigView {
  enabled: boolean;
  transitionDoneAt: string | null;
  boosterPrice: number;
  cardsPerBooster: number;
  weeklyTradeLimit: number;
  fragmentsPerBooster: number;
  overlays: TcgOverlaySlot[];
}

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
  prerequisites: { activeSets: number; playableCards: number; ready: boolean };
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
