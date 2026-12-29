import type { CardLook } from '../../shared/visual-identity/card-look';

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
  Description?: string | null;
  ImageURL?: string | null;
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
  Hex?: string | null;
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

export type TournamentEntry = 'main' | 'secondChance';

export interface StoredTournament extends TournamentSlot {
  id: string;
  estimated: boolean;
  participants: string[];
  secondChanceParticipants: string[];
  announcementChannelId: string | null;
  announcementMessageId: string | null;
  announcementRoleId: string | null;
  announcedAt: number | null;
  announcementDeleted?: boolean;
  test?: boolean;
  fictiveSecondChance?: boolean;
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
  claimScheduleSlot(slot: string, nowS: number): Promise<boolean>;
  saveScheduleStatus(status: ScheduleSyncStatus): Promise<void>;
  claimShopDay(day: string, nowS: number): Promise<boolean>;
  releaseShopDay(retryAfterS: number): Promise<void>;
  announcementExpirySince(nowS: number): Promise<number>;
}

export type RlRegistrationStore = Pick<RlTournamentStore, 'findById' | 'addParticipant' | 'removeParticipant'>;

export interface RlTestTournamentStore extends RlRegistrationStore {
  replace(slot: TournamentSlot, options: { fictiveSecondChance: boolean; roleId: string | null }): Promise<StoredTournament>;
  saveAnnouncement(id: string, channelId: string, messageId: string): Promise<void>;
}

export interface PostedAnnouncement {
  tournamentId: string;
  title: string;
  channelId: string;
  messageId: string;
}

export interface RlTournamentStore {
  upsertObserved(slots: TournamentSlot[]): Promise<void>;
  insertEstimated(slots: TournamentSlot[]): Promise<number>;
  findBetween(fromS: number, toS: number, filter?: { estimated?: boolean }): Promise<StoredTournament[]>;
  observedCoverageEnd(): Promise<number | null>;
  deleteUnconfirmedEstimates(fromS: number, toS: number, keepKeys: string[]): Promise<void>;
  findById(id: string): Promise<StoredTournament | null>;
  claimAnnouncement(id: string, nowS: number, roleId: string | null): Promise<boolean>;
  saveAnnouncement(id: string, channelId: string, messageId: string): Promise<void>;
  releaseAnnouncement(id: string): Promise<void>;
  findStartedAnnouncements(started: { fromS: number; toS: number }, staleClaimS: number, limit: number): Promise<PostedAnnouncement[]>;
  claimAnnouncementDeletion(id: string, nowS: number, staleClaimS: number): Promise<boolean>;
  confirmAnnouncementDeletion(id: string, nowS: number): Promise<void>;
  releaseAnnouncementDeletion(id: string, claimedAtS: number): Promise<void>;
  addParticipant(id: string, entry: TournamentEntry, userId: string): Promise<StoredTournament | null>;
  removeParticipant(id: string, userId: string): Promise<StoredTournament | null>;
}

export interface ShopLine {
  name: string | null;
  productId: number | null;
  slot: string | null;
  description: string | null;
  rarity: string | null;
  paint: string | null;
  paintHex: string | null;
  paintId: number | null;
  extraItems: number;
  price: number | null;
  currencyId: number | null;
  imageUrl: string | null;
  endDate: number | null;
  featured: boolean;
}

export interface ShopSection {
  title: string;
  lines: ShopLine[];
}

export interface ShopSnapshotData {
  day: string;
  takenAt: number;
  endsAt: number | null;
  sections: ShopSection[];
}

export interface ShopSnapshot extends ShopSnapshotData {
  id: string;
}

export interface RlShopSnapshotStore {
  save(snapshot: ShopSnapshotData): Promise<ShopSnapshot>;
  find(id: string): Promise<ShopSnapshot | null>;
}

export interface ShopRenderer {
  render(snapshot: ShopSnapshot, sectionIndex: number, nowS: number, look?: CardLook): Promise<Buffer[]>;
}

export interface ShopView {
  snapshot: ShopSnapshot;
  sectionIndex: number;
  images: Buffer[] | null;
}

export type MessageDeletion = 'deleted' | 'missing' | 'forbidden';

export interface RlDiscordGateway {
  postTournament(channelId: string, tournament: StoredTournament): Promise<string>;
  deleteMessage(channelId: string, messageId: string): Promise<MessageDeletion>;
  postShop(channelId: string, view: ShopView): Promise<void>;
}

export type RlLogger = (level: 'info' | 'warning' | 'error', title: string, message: string) => void;
