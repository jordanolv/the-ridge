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

export interface PeakHuntersCollectionEntry {
  mountain: PeakHuntersMountain;
  unlockedAt: Date | null;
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
  mountainById(id: string): PeakHuntersMountain | undefined;
  userCollection(userId: string): Promise<PeakHuntersCollectionEntry[]>;
  packStock(userId: string): Promise<PeakHuntersPackStock>;
  openPack(userId: string, tier: ExpeditionTier, options?: PeakHuntersOpenPackOptions): Promise<PeakHuntersPackOpening>;
  findCommittedPackOpening(userId: string, requestId: string): Promise<PeakHuntersPackReceipt | null>;
  renderPackStrip(cards: PeakHuntersCardDraw[]): Promise<Buffer>;
  activityPacksChannelId(): Promise<string | null>;
}
