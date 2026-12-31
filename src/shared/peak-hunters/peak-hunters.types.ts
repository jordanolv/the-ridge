export type MountainRarity = 'common' | 'rare' | 'epic' | 'legendary';

export type ExpeditionTier = 'sentier' | 'falaise' | 'sommet';

export type PackOrigin = 'discord' | 'activity';

export interface PeakHuntersRarityMeta {
  id: MountainRarity;
  label: string;
  emoji: string;
  nameEmoji: string;
  color: number;
}

export interface PeakHuntersTierMeta {
  id: ExpeditionTier;
  label: string;
  emoji: string;
  color: number;
  description: string;
  cards: number;
}

export interface PeakHuntersMountain {
  id: string;
  mountainLabel: string;
  altitude: string;
  elevation: number;
  countries: string[];
  flags: string[];
  image: string;
  rarity: MountainRarity;
  lat: number | null;
  lng: number | null;
}

export interface PeakHuntersCardOutcome {
  mountainId: string;
  rarity: MountainRarity;
  isDuplicate: boolean;
  fragmentsGained: number;
  expeditionsAwarded: number;
}

export interface PeakHuntersCardDraw extends PeakHuntersCardOutcome {
  mountain: PeakHuntersMountain;
  expeditionsSummary: string;
}

export interface PeakHuntersPackReceipt {
  openingId: string;
  requestId: string;
  tier: ExpeditionTier;
  cards: PeakHuntersCardOutcome[];
  openedAt: Date;
}

export type PeakHuntersPackOpening =
  | { ok: true; cards: PeakHuntersCardDraw[]; alreadyCommitted?: boolean }
  | { ok: false; reason: 'no-pack' | 'draw-failed' };

export type PeakHuntersPackStock = Record<ExpeditionTier, number>;
export type PeakHuntersTicketStock = Record<ExpeditionTier, number>;

export interface PeakHuntersGift {
  packs: Partial<Record<ExpeditionTier, number>>;
  tickets: Partial<Record<ExpeditionTier, number>>;
}

export interface PeakHuntersStock {
  packs: PeakHuntersPackStock;
  tickets: PeakHuntersTicketStock;
  fragments: number;
  mountains: number;
}

export interface PeakHuntersMemberStock extends PeakHuntersStock {
  userId: string;
  /** Stocks figés par une conversion déjà commencée avec ce reçu : c'est eux, pas les stocks courants, qui seront réglés. */
  converted: PeakHuntersStock | null;
}

export interface PeakHuntersDailyMountain {
  date: string;
  mountain: PeakHuntersMountain;
  owned: boolean;
  rewardClaimed: boolean;
  duplicateFragments: number;
  voiceSecondsToday: number;
  unlockSecondsRequired: number;
}

export interface PeakHuntersActiveRaid {
  mountain: PeakHuntersMountain;
  currentHp: number;
  maxHp: number;
  endsAt: Date;
  participants: number;
  userContribution: number;
}

export interface PeakHuntersExpeditionStatus {
  tickets: PeakHuntersTicketStock;
  opened: PeakHuntersTicketStock;
  fragments: number;
  fragmentsPerExpedition: number;
  totalUnlocked: number;
  totalMountains: number;
  dailyMountain: PeakHuntersDailyMountain | null;
  activeRaid: PeakHuntersActiveRaid | null;
}

export interface PeakHuntersLaunchExpeditionOptions {
  count?: number;
  origin?: PackOrigin;
  requestId?: string;
}

export type PeakHuntersExpeditionLaunch =
  | {
      ok: true;
      alreadyCommitted: boolean;
      tier: ExpeditionTier;
      cards: PeakHuntersCardDraw[];
      tickets: PeakHuntersTicketStock;
      fragments: number;
      totalUnlocked: number;
    }
  | { ok: false; reason: 'no-ticket' | 'draw-failed' };

export interface PeakHuntersCollectionEntry {
  mountain: PeakHuntersMountain;
  unlockedAt: Date | null;
}

export interface PeakHuntersRankEntry {
  userId: string;
  total: number;
  byRarity: Record<MountainRarity, number>;
}

export interface PeakHuntersStanding {
  rank: number;
  total: number;
  neighborTotal: number | null;
}

export interface PeakHuntersRankingPage {
  totalMountains: number;
  totalEntries: number;
  page: number;
  entries: PeakHuntersRankEntry[];
  requesterStanding: PeakHuntersStanding | null;
}

export interface PeakHuntersOpenPackOptions {
  origin?: PackOrigin;
  idempotency?: { openingId: string; requestId: string };
}

export interface PackOpenedEvent {
  userId: string;
  tier: ExpeditionTier;
  cards: { mountain: { id: string; mountainLabel: string }; rarity: MountainRarity; isDuplicate: boolean }[];
  origin: PackOrigin;
}

declare module '../events/bot-event-bus' {
  interface BotEventMap {
    'peak-hunters:pack:opened': PackOpenedEvent;
  }
}

export interface PeakHuntersGateway {
  rarities(): PeakHuntersRarityMeta[];
  rarityMeta(rarity: MountainRarity): PeakHuntersRarityMeta;
  highestRarity(rarities: MountainRarity[]): MountainRarity;
  tiers(): PeakHuntersTierMeta[];
  tierMeta(tier: ExpeditionTier): PeakHuntersTierMeta;
  rarityOdds(tier: ExpeditionTier): Record<MountainRarity, number>;
  fragmentsPerExpedition(): number;
  dailyUnlockSeconds(): number;
  totalMountains(): number;
  collectionRankingPage(page: number, pageSize: number, requesterId?: string): Promise<PeakHuntersRankingPage>;
  mountainById(id: string): PeakHuntersMountain | undefined;
  userCollection(userId: string): Promise<PeakHuntersCollectionEntry[]>;
  /** `true` si la montagne entre dans la collection, `false` si elle y était déjà : un rejeu ne pousse rien. */
  unlockMountain(userId: string, mountainId: string, at: Date): Promise<boolean>;
  packStock(userId: string): Promise<PeakHuntersPackStock>;
  grantPacks(userId: string, tier: ExpeditionTier, quantity: number): Promise<void>;
  /** Packs et expéditions offerts, crédités une seule fois par reçu, sans le journal d'achat de la boutique. */
  /** Palier d'une expédition gagnée en récompense, tiré comme les gains du quiz. */
  rollRewardTier(): ExpeditionTier;
  creditGift(userId: string, receipt: string, gift: PeakHuntersGift): Promise<void>;
  openPack(userId: string, tier: ExpeditionTier, options?: PeakHuntersOpenPackOptions): Promise<PeakHuntersPackOpening>;
  findCommittedPackOpening(userId: string, requestId: string): Promise<PeakHuntersPackReceipt | null>;
  expeditionStatus(userId: string): Promise<PeakHuntersExpeditionStatus>;
  launchExpedition(
    userId: string,
    tier: ExpeditionTier,
    options?: PeakHuntersLaunchExpeditionOptions,
  ): Promise<PeakHuntersExpeditionLaunch>;
  renderPackStrip(cards: PeakHuntersCardDraw[]): Promise<Buffer>;
  /** Stocks des membres qui ont des packs, tickets, fragments ou montagnes, ou déjà convertis avec ce reçu. */
  memberStocks(receipt: string): Promise<PeakHuntersMemberStock[]>;
  /**
   * Fige et remet à zéro packs, tickets et fragments en une écriture, montagnes intactes. Un rejeu avec le même
   * reçu rend les stocks figés la première fois sans rien toucher ; `null` si le membre n'a aucun document.
   */
  convertStocksOnce(userId: string, receipt: string): Promise<PeakHuntersStock | null>;
  activityPacksChannelId(): Promise<string | null>;
}
