import { DEFAULT_CARD_LOOK, type CardLook } from '../../../shared/visual-identity/card-look';
import {
  PrimeApi,
  PrimePaint,
  PrimeProduct,
  PrimeScheduledTournament,
  PrimeShop,
  PrimeShopCatalogue,
  MessageDeletion,
  RlConfigStore,
  RlDiscordGateway,
  RlLogger,
  RlSettings,
  RlShopSnapshotStore,
  RlTestTournamentStore,
  RlTournamentStore,
  ScheduleSyncStatus,
  ShopRenderer,
  ShopSnapshot,
  ShopSnapshotData,
  ShopView,
  StoredTournament,
  TournamentEntry,
  TournamentSlot,
} from '../rocket-league.types';
import { RlServices, createRlServices } from '../services/rl.services';

export const DEFAULT_SETTINGS: RlSettings = {
  enabled: true,
  channelId: 'tournaments-channel',
  roleId: null,
  modes: [],
  teamSizes: [],
  shopEnabled: false,
  shopChannelId: null,
  shopPostTime: '21:00',
};

export class FakeConfig implements RlConfigStore {
  settings: RlSettings;
  lastScheduleSlot: string | null = null;
  lastFetchAt: number | null = null;
  lastShopPostDay: string | null = null;
  shopRetryAfter: number | null = null;
  statuses: ScheduleSyncStatus[] = [];

  constructor(settings: Partial<RlSettings> = {}) {
    this.settings = { ...DEFAULT_SETTINGS, ...settings };
  }

  async get() { return { ...this.settings }; }

  async claimScheduleSlot(slot: string, nowS: number) {
    if (this.lastScheduleSlot !== null && this.lastScheduleSlot >= slot) return false;
    this.lastScheduleSlot = slot;
    this.lastFetchAt = nowS;
    return true;
  }

  async saveScheduleStatus(status: ScheduleSyncStatus) { this.statuses.push(status); }

  async claimShopDay(day: string, nowS: number) {
    if (this.lastShopPostDay === day || (this.shopRetryAfter !== null && this.shopRetryAfter > nowS)) return false;
    this.lastShopPostDay = day;
    this.shopRetryAfter = null;
    return true;
  }

  async releaseShopDay(retryAfterS: number) {
    this.lastShopPostDay = null;
    this.shopRetryAfter = retryAfterS;
  }

  announcementExpirySinceS: number | null = null;

  async announcementExpirySince(nowS: number) {
    this.announcementExpirySinceS ??= nowS;
    return this.announcementExpirySinceS;
  }
}

export class FakeTournaments implements RlTournamentStore {
  docs: StoredTournament[] = [];
  private nextId = 1;

  private create(slot: TournamentSlot, estimated: boolean): StoredTournament {
    return {
      ...slot, id: String(this.nextId++), estimated, participants: [], secondChanceParticipants: [],
      announcementChannelId: null, announcementMessageId: null, announcementRoleId: null, announcedAt: null,
    };
  }

  byKey(key: string) { return this.docs.find((doc) => doc.key === key); }

  async upsertObserved(slots: TournamentSlot[]) {
    for (const slot of slots) {
      const existing = this.byKey(slot.key);
      if (existing) Object.assign(existing, slot, { estimated: false });
      else this.docs.push(this.create(slot, false));
    }
  }

  async insertEstimated(slots: TournamentSlot[]) {
    let added = 0;
    for (const slot of slots) {
      if (this.byKey(slot.key)) continue;
      this.docs.push(this.create(slot, true));
      added++;
    }
    return added;
  }

  async findBetween(fromS: number, toS: number, filter: { estimated?: boolean } = {}) {
    return this.docs
      .filter((doc) => doc.startTime >= fromS && doc.startTime <= toS)
      .filter((doc) => filter.estimated === undefined || doc.estimated === filter.estimated)
      .sort((a, b) => a.startTime - b.startTime)
      .map((doc) => this.copy(doc));
  }

  async observedCoverageEnd() {
    const observed = this.docs.filter((doc) => !doc.estimated).map((doc) => doc.startTime);
    return observed.length ? Math.max(...observed) : null;
  }

  async deleteUnconfirmedEstimates(fromS: number, toS: number, keepKeys: string[]) {
    this.docs = this.docs.filter((doc) => !(doc.estimated && doc.announcedAt === null && !keepKeys.includes(doc.key)
      && doc.startTime >= fromS && doc.startTime <= toS));
  }

  private byId(id: string) { return this.docs.find((doc) => doc.id === id); }

  private copy(doc: StoredTournament): StoredTournament {
    return { ...doc, participants: [...doc.participants], secondChanceParticipants: [...doc.secondChanceParticipants] };
  }

  async findById(id: string) {
    const doc = this.byId(id);
    return doc ? this.copy(doc) : null;
  }

  async claimAnnouncement(id: string, nowS: number, roleId: string | null) {
    const doc = this.byId(id);
    if (!doc || doc.announcedAt !== null) return false;
    Object.assign(doc, { announcedAt: nowS, announcementRoleId: roleId });
    return true;
  }

  async saveAnnouncement(id: string, channelId: string, messageId: string) {
    Object.assign(this.byId(id)!, { announcementChannelId: channelId, announcementMessageId: messageId });
  }

  async releaseAnnouncement(id: string) {
    const doc = this.byId(id);
    if (doc && !doc.announcementMessageId) doc.announcedAt = null;
  }

  announcementDeletionClaims = new Map<string, number>();
  announcementDeletedAt = new Map<string, number>();

  private deletionClaimFree(id: string, staleClaimS: number) {
    const claimedAt = this.announcementDeletionClaims.get(id);
    return !this.announcementDeletedAt.has(id) && (claimedAt === undefined || claimedAt <= staleClaimS);
  }

  async findStartedAnnouncements(started: { fromS: number; toS: number }, staleClaimS: number, limit: number) {
    return this.docs
      .filter((doc) => doc.startTime >= started.fromS && doc.startTime <= started.toS && doc.announcementChannelId && doc.announcementMessageId && this.deletionClaimFree(doc.id, staleClaimS))
      .sort((a, b) => b.startTime - a.startTime)
      .slice(0, limit)
      .map((doc) => ({ tournamentId: doc.id, title: doc.title, channelId: doc.announcementChannelId!, messageId: doc.announcementMessageId! }));
  }

  async claimAnnouncementDeletion(id: string, nowS: number, staleClaimS: number) {
    if (!this.byId(id) || !this.deletionClaimFree(id, staleClaimS)) return false;
    this.announcementDeletionClaims.set(id, nowS);
    return true;
  }

  async confirmAnnouncementDeletion(id: string, nowS: number) {
    this.announcementDeletedAt.set(id, nowS);
  }

  async releaseAnnouncementDeletion(id: string, claimedAtS: number) {
    if (this.announcementDeletionClaims.get(id) === claimedAtS) this.announcementDeletionClaims.delete(id);
  }

  async addParticipant(id: string, entry: TournamentEntry, userId: string) {
    const doc = this.byId(id);
    if (!doc) return null;
    const list = entry === 'main' ? doc.participants : doc.secondChanceParticipants;
    if (!list.includes(userId)) list.push(userId);
    return this.findById(id);
  }

  async removeParticipant(id: string, userId: string) {
    const doc = this.byId(id);
    if (!doc) return null;
    doc.participants = doc.participants.filter((participant) => participant !== userId);
    doc.secondChanceParticipants = doc.secondChanceParticipants.filter((participant) => participant !== userId);
    return this.findById(id);
  }
}

export class FakeTestTournaments extends FakeTournaments implements RlTestTournamentStore {
  async replace(slot: TournamentSlot, { fictiveSecondChance, roleId }: { fictiveSecondChance: boolean; roleId: string | null }) {
    this.docs = [];
    await this.upsertObserved([slot]);
    Object.assign(this.docs[0], { test: true, fictiveSecondChance, estimated: false, announcementRoleId: roleId });
    return (await this.findById(this.docs[0].id))!;
  }
}

export class FakeDiscord implements RlDiscordGateway {
  posts: { channelId: string; tournament: StoredTournament; messageId: string }[] = [];
  shops: { channelId: string; view: ShopView }[] = [];
  failNextPost = false;

  async postTournament(channelId: string, tournament: StoredTournament) {
    if (this.failNextPost) {
      this.failNextPost = false;
      throw new Error('Discord indisponible');
    }
    const messageId = `msg-${this.posts.length + 1}`;
    this.posts.push({ channelId, tournament, messageId });
    return messageId;
  }

  async postShop(channelId: string, view: ShopView) {
    this.shops.push({ channelId, view });
  }

  deletions: { channelId: string; messageId: string }[] = [];
  missingMessages = new Set<string>();
  forbiddenMessages = new Set<string>();
  deletionFailures = 0;

  async deleteMessage(channelId: string, messageId: string): Promise<MessageDeletion> {
    if (this.deletionFailures > 0) {
      this.deletionFailures--;
      throw new Error('Discord indisponible');
    }
    if (this.forbiddenMessages.has(messageId)) return 'forbidden';
    if (this.missingMessages.has(messageId)) return 'missing';
    this.deletions.push({ channelId, messageId });
    this.missingMessages.add(messageId);
    return 'deleted';
  }
}

export class FakeSnapshots implements RlShopSnapshotStore {
  docs: ShopSnapshot[] = [];

  async save(snapshot: ShopSnapshotData) {
    const saved = { ...snapshot, id: (this.docs.length + 1).toString(16).padStart(24, '0') };
    this.docs.push(saved);
    return saved;
  }

  async find(id: string) { return this.docs.find((doc) => doc.id === id) ?? null; }
}

export class FakeRenderer implements ShopRenderer {
  renders: { snapshotId: string; sectionIndex: number; look: CardLook }[] = [];
  fail = false;

  async render(snapshot: ShopSnapshot, sectionIndex: number, _nowS: number, look: CardLook = DEFAULT_CARD_LOOK) {
    this.renders.push({ snapshotId: snapshot.id, sectionIndex, look });
    if (this.fail) throw new Error('rendu impossible');
    return [Buffer.from(look === DEFAULT_CARD_LOOK ? `png-${snapshot.id}-${sectionIndex}` : `png-${snapshot.id}-${sectionIndex}-${look}`)];
  }
}

export class FakePrime implements PrimeApi {
  calls: string[] = [];
  schedule: PrimeScheduledTournament[] | Error = [];
  shops: PrimeShop[] = [];
  catalogues: PrimeShopCatalogue[] = [];
  products: PrimeProduct[] = [];
  paints: PrimePaint[] = [];

  async getSchedule(region: string) {
    this.calls.push(`GetSchedule:${region}`);
    if (this.schedule instanceof Error) throw this.schedule;
    return this.schedule;
  }

  async getStandardShops() { this.calls.push('GetStandardShops'); return this.shops; }

  async getShopCatalogue(ids: number[]) {
    this.calls.push(`GetShopCatalogue:${ids.join(',')}`);
    return this.catalogues.filter((catalogue) => ids.includes(catalogue.ShopID));
  }

  async getProducts(ids: number[]) {
    this.calls.push(`GetProducts:${ids.length}`);
    return this.products.filter((product) => ids.includes(product.ID));
  }

  async getPaints() { this.calls.push('GetPaints'); return this.paints; }

  async getProductThumbnail(productId: number, paintId: number | null) {
    this.calls.push(`GetProductThumbnail:${productId}:${paintId}`);
    return Buffer.from(`jpeg-${productId}`);
  }
}

export interface RlHarness {
  services: RlServices;
  config: FakeConfig;
  tournaments: FakeTournaments;
  testTournaments: FakeTestTournaments;
  discord: FakeDiscord;
  prime: FakePrime;
  snapshots: FakeSnapshots;
  renderer: FakeRenderer;
  logs: { level: string; title: string; message: string }[];
  clock: { nowS: number };
  looks: Map<string, CardLook>;
}

interface HarnessOptions {
  token?: string | null;
  settings?: Partial<RlSettings>;
  nowS?: number;
  snapshots?: FakeSnapshots;
  cardLook?: (userId: string) => Promise<CardLook>;
}

export function rlHarness(options: HarnessOptions = {}): RlHarness {
  const config = new FakeConfig(options.settings);
  const tournaments = new FakeTournaments();
  const testTournaments = new FakeTestTournaments();
  const discord = new FakeDiscord();
  const prime = new FakePrime();
  const snapshots = options.snapshots ?? new FakeSnapshots();
  const renderer = new FakeRenderer();
  const logs: RlHarness['logs'] = [];
  const clock = { nowS: options.nowS ?? 1_797_400_000 };
  const looks = new Map<string, CardLook>();
  const log: RlLogger = (level, title, message) => { logs.push({ level, title, message }); };
  const services = createRlServices({
    token: options.token === undefined ? 'test-token' : options.token,
    prime,
    config,
    tournaments,
    testTournaments,
    snapshots,
    renderer,
    discord,
    log,
    now: () => new Date(clock.nowS * 1000),
    cardLook: options.cardLook ?? (async (userId) => looks.get(userId) ?? DEFAULT_CARD_LOOK),
  });
  return { services, config, tournaments, testTournaments, discord, prime, snapshots, renderer, logs, clock, looks };
}

export function anotherInstance(h: RlHarness): RlServices {
  return createRlServices({
    token: 'test-token',
    prime: h.prime,
    config: h.config,
    tournaments: h.tournaments,
    testTournaments: h.testTournaments,
    snapshots: h.snapshots,
    renderer: h.renderer,
    discord: h.discord,
    log: () => {},
    now: () => new Date(h.clock.nowS * 1000),
  });
}
