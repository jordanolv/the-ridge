export interface PrimeTournament {
  ID: number;
  Title: string | null;
  StartTime: number;
  GameMode: number;
  TeamSize: number;
  ScheduleID: number;
}

export interface PrimeScheduledTournament {
  Time: number;
  ScheduleID: number;
  Tournaments: PrimeTournament[];
}

export interface PrimeShop {
  ID: number;
  Name: string | null;
  Type: string | null;
  StartDate: number | null;
  EndDate: number | null;
}

export interface PrimeShopPrice {
  ID: number;
  Amount: number;
}

export interface PrimeShopItem {
  ShopItemID: number;
  Title: string | null;
  StartDate: number | null;
  EndDate: number | null;
  Costs: { Price: PrimeShopPrice[] | null; Discount: { Price: PrimeShopPrice[] | null } | null }[] | null;
  DeliverableProducts: {
    Count: number;
    Product: { ProductID: number; Attributes: { Key: string; Value: string }[] | null };
  }[] | null;
}

export interface PrimeShopCatalogue {
  ShopID: number;
  ShopItems: PrimeShopItem[] | null;
}

export interface PrimeProduct {
  ID: number;
  Label: string | null;
  LongLabel: string | null;
  SlotLabel: string | null;
  QualityLabel: string | null;
}

export interface PrimePaint {
  ID: number;
  Label: string;
}

export interface PrimeApi {
  getSchedule(region: string): Promise<PrimeScheduledTournament[]>;
  getStandardShops(): Promise<PrimeShop[]>;
  getShopCatalogue(shopIds: number[]): Promise<PrimeShopCatalogue[]>;
  getProducts(productIds: number[]): Promise<PrimeProduct[]>;
  getPaints(): Promise<PrimePaint[]>;
  getProductThumbnail(productId: number, paintId: number | null): Promise<Buffer | null>;
}

export interface TournamentSlot {
  key: string;
  startTime: number;
  title: string;
  mode: string;
  teamSize: number;
  secondChanceTime: number | null;
}

export interface StoredTournament extends TournamentSlot {
  id: string;
  estimated: boolean;
  participants: string[];
  announcementChannelId: string | null;
  announcementMessageId: string | null;
  announcedAt: number | null;
  remindedAt: number | null;
}

export interface TournamentFilters {
  modes: string[];
  teamSizes: number[];
}

export interface RlSettings extends TournamentFilters {
  enabled: boolean;
  channelId: string | null;
  roleId: string | null;
  shopEnabled: boolean;
  shopChannelId: string | null;
  shopPostTime: string;
}

export type ScheduleSyncOutcome = 'disabled' | 'no-token' | 'not-due' | 'synced' | 'fallback';

export interface ScheduleSyncStatus {
  at: number;
  outcome: 'synced' | 'fallback';
  error: string | null;
  estimatedAdded: number;
}

export interface RlConfigStore {
  get(): Promise<RlSettings>;
  claimScheduleFetch(nowS: number, intervalS: number): Promise<boolean>;
  saveScheduleStatus(status: ScheduleSyncStatus): Promise<void>;
  claimShopDay(day: string, nowS: number): Promise<boolean>;
  releaseShopDay(retryAfterS: number): Promise<void>;
}

export interface RlTournamentStore {
  upsertObserved(slots: TournamentSlot[]): Promise<void>;
  insertEstimated(slots: TournamentSlot[]): Promise<number>;
  findBetween(fromS: number, toS: number, filter?: { estimated?: boolean }): Promise<StoredTournament[]>;
  observedCoverageEnd(): Promise<number | null>;
  deleteUnconfirmedEstimates(fromS: number, toS: number, keepKeys: string[]): Promise<void>;
  findById(id: string): Promise<StoredTournament | null>;
  claimAnnouncement(id: string, nowS: number): Promise<boolean>;
  saveAnnouncement(id: string, channelId: string, messageId: string): Promise<void>;
  releaseAnnouncement(id: string): Promise<void>;
  claimReminder(id: string, nowS: number): Promise<boolean>;
  releaseReminder(id: string): Promise<void>;
  addParticipant(id: string, userId: string): Promise<StoredTournament | null>;
  removeParticipant(id: string, userId: string): Promise<StoredTournament | null>;
}

export interface ShopLine {
  name: string;
  slot: string | null;
  rarity: string | null;
  paint: string | null;
  extraItems: number;
  price: number | null;
  currencyId: number | null;
  productId: number | null;
  paintId: number | null;
}

export interface ShopSection {
  title: string;
  lines: ShopLine[];
}

export interface ShopPost {
  day: string;
  endsAt: number | null;
  sections: ShopSection[];
  thumbnails: (Buffer | null)[];
}

export interface RlDiscordGateway {
  postTournament(channelId: string, tournament: StoredTournament): Promise<string>;
  postReminder(channelId: string, tournament: StoredTournament, roleId: string | null): Promise<void>;
  postShop(channelId: string, post: ShopPost): Promise<void>;
}

export type RlLogger = (level: 'info' | 'warning' | 'error', title: string, message: string) => void;
