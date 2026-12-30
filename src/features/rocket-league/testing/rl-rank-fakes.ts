import { DEFAULT_CARD_LOOK, type CardLook } from '../../../shared/visual-identity/card-look';
import {
  FrozenPodium,
  LinkOutcome,
  MemberProfile,
  PlayerSnapshot,
  PodiumCategory,
  PodiumView,
  PrimePlayerSkills,
  PrimePlayersApi,
  PrimeResolvedUser,
  PrimeStat,
  RankRolesGateway,
  RankRolesStatus,
  RlLink,
  RlLinkStore,
  RlPodiumStore,
  RlRankConfigStore,
  RlRankDiscord,
  RlRankImages,
  RlRankSettings,
  RlRewardStore,
  RoleSyncScope,
  StoredPodium,
} from '../rl-ranks.types';
import { RlLogger } from '../rocket-league.types';
import { PODIUM_MAX_ATTEMPTS } from '../rocket-league.constants';
import { RlRankServices, createRlRankServices } from '../services/rl-ranks.services';
import { RankedMember } from '../services/ranking.rules';

export const MONDAY_10H_PARIS = new Date('2026-12-14T09:05:00Z');

export class FakePrimePlayers implements PrimePlayersApi {
  accounts = new Map<string, string>();
  skills = new Map<string, PrimePlayerSkills['Skills']>();
  stats = new Map<string, Partial<Record<PrimeStat, number>>>();
  calls: string[] = [];
  failWith: Error | null = null;
  skillsGates = new Map<string, Promise<void>>();

  private guard(call: string): void {
    this.calls.push(call);
    if (this.failWith) throw this.failWith;
  }

  async resolveUser(name: string): Promise<PrimeResolvedUser | null> {
    this.guard(`resolve:${name}`);
    const id = this.accounts.get(name.toLowerCase());
    return id ? { AccountID: id, DisplayName: name } : null;
  }

  async getPlayersSkills(playerIds: string[]): Promise<PrimePlayerSkills[]> {
    this.guard(`skills:${playerIds.length}`);
    await Promise.all(playerIds.map((playerId) => this.skillsGates.get(playerId.split('|')[1])));
    return playerIds.flatMap((playerId) => {
      const skills = this.skills.get(playerId.split('|')[1]);
      return skills ? [{ PlayerID: playerId, Skills: skills }] : [];
    });
  }

  async getStatValue(playerId: string, stat: PrimeStat): Promise<number | null> {
    this.guard(`stat:${stat}`);
    return this.stats.get(playerId.split('|')[1])?.[stat] ?? null;
  }

  player(accountId: string, name: string, doublesMu: number, wins: number, mvps: number, tier = 10): void {
    this.accounts.set(name.toLowerCase(), accountId);
    this.skills.set(accountId, [{ Playlist: 11, Tier: tier, Division: 1, MMR: doublesMu }]);
    this.stats.set(accountId, { Wins: wins, MVPs: mvps });
  }
}

export class FakeLinks implements RlLinkStore {
  links: RlLink[] = [];

  async findByDiscordId(discordId: string) {
    return this.links.find((l) => l.discordId === discordId) ?? null;
  }

  async findAll() {
    return [...this.links];
  }

  async link(link: Omit<RlLink, 'baseline'>): Promise<LinkOutcome> {
    const owner = this.links.find((l) => l.accountId === link.accountId);
    if (owner && owner.discordId !== link.discordId) return 'taken';
    const existing = this.links.find((l) => l.discordId === link.discordId);
    if (existing) Object.assign(existing, link, existing.accountId === link.accountId ? {} : { baseline: null });
    else this.links.push({ ...link, baseline: null });
    return 'linked';
  }

  async unlink(discordId: string) {
    const link = this.links.find((l) => l.discordId === discordId) ?? null;
    this.links = this.links.filter((l) => l.discordId !== discordId);
    return link;
  }

  async saveBaseline(discordId: string, accountId: string, snapshot: PlayerSnapshot) {
    const link = this.links.find((l) => l.discordId === discordId && l.accountId === accountId);
    if (link) link.baseline = snapshot;
  }

  add(discordId: string, accountId: string, baseline: PlayerSnapshot | null): void {
    this.links.push({ discordId, accountId, epicName: `Epic${discordId}`, linkedAt: 0, baseline });
  }
}

export const DEFAULT_RANK_SETTINGS: RlRankSettings = {
  podiumEnabled: true,
  podiumChannelId: 'podium-channel',
  podiumMinWins: 5,
  podiumRewards: { wins: [15, 10, 5], mmr: [30, 20, 10], mvp: [30, 20, 10] },
  rankRolesEnabled: true,
  rankRoles: [{ group: 'platinum', roleId: 'r-plat' }, { group: 'diamond', roleId: 'r-diamond' }],
};

export class FakeRankConfig implements RlRankConfigStore {
  settings: RlRankSettings = structuredClone(DEFAULT_RANK_SETTINGS);
  rolesDay: string | null = null;
  statuses: RankRolesStatus[] = [];

  async getRankSettings() {
    return structuredClone(this.settings);
  }

  async claimRankRolesDay(day: string) {
    if (this.rolesDay !== null && this.rolesDay >= day) return false;
    this.rolesDay = day;
    return true;
  }

  async saveRankRolesStatus(status: RankRolesStatus) {
    this.statuses.push(status);
  }
}

export class FakePodiums implements RlPodiumStore {
  podiums = new Map<string, StoredPodium>();

  async find(week: string) {
    const podium = this.podiums.get(week);
    return podium ? structuredClone(podium) : null;
  }

  async create(podium: FrozenPodium) {
    if (this.podiums.has(podium.week)) return false;
    this.podiums.set(podium.week, { ...structuredClone(podium), baselinesSaved: false, rewardsPaid: false, payAttempts: 0, postedAt: null, postAttempts: 0 });
    return true;
  }

  async markBaselinesSaved(week: string) {
    const podium = this.podiums.get(week);
    if (podium) podium.baselinesSaved = true;
  }

  async findUnfinished(sinceS: number) {
    const open = [...this.podiums.values()]
      .filter((p) => p.toS >= sinceS && (!p.baselinesSaved || !p.rewardsPaid || (p.postedAt === null && p.postAttempts < PODIUM_MAX_ATTEMPTS)))
      .sort((a, b) => b.toS - a.toS);
    return open[0] ? structuredClone(open[0]) : null;
  }

  async markRewardsPaid(week: string) {
    const podium = this.podiums.get(week);
    if (podium) podium.rewardsPaid = true;
  }

  async recordPayFailure(week: string) {
    const podium = this.podiums.get(week);
    if (podium) podium.payAttempts++;
  }

  async claimPost(week: string, nowS: number) {
    const podium = this.podiums.get(week);
    if (!podium || podium.postedAt !== null) return false;
    podium.postedAt = nowS;
    return true;
  }

  async releasePost(week: string) {
    const podium = this.podiums.get(week);
    if (!podium) return;
    podium.postedAt = null;
    podium.postAttempts++;
  }
}

export class FakeRewards implements RlRewardStore {
  claims = new Map<string, { category: PodiumCategory; amount: number; paid: boolean; claimedAt: number }>();

  async rewardedIn(week: string) {
    return [...this.claims.keys()].filter((k) => k.startsWith(`${week}:`)).map((k) => k.split(':')[1]);
  }

  async claim(week: string, discordId: string, category: PodiumCategory, amount: number, nowS: number) {
    const key = `${week}:${discordId}`;
    if (this.claims.has(key)) return false;
    this.claims.set(key, { category, amount, paid: false, claimedAt: nowS });
    return true;
  }

  async confirm(week: string, discordId: string) {
    const claim = this.claims.get(`${week}:${discordId}`);
    if (claim) claim.paid = true;
  }

  async release(week: string, discordId: string) {
    if (!this.claims.get(`${week}:${discordId}`)?.paid) this.claims.delete(`${week}:${discordId}`);
  }

  async find(week: string, discordId: string) {
    const claim = this.claims.get(`${week}:${discordId}`);
    return claim ? { paid: claim.paid, claimedAt: claim.claimedAt } : null;
  }
}

export class FakeRoles implements RankRolesGateway {
  syncs: { plan: Map<string, string[]>; managed: string[]; scope: RoleSyncScope }[] = [];
  problemText: string | null = null;

  async problem() {
    return this.problemText;
  }

  async sync(plan: Map<string, string[]>, managed: string[], scope: RoleSyncScope) {
    this.syncs.push({ plan, managed, scope });
    return plan.size;
  }
}

export class FakeRankDiscord implements RlRankDiscord {
  posts: { channelId: string; view: PodiumView; image: Buffer | null }[] = [];
  failPost: Error | null = null;

  async memberProfiles(ids: string[]) {
    return new Map<string, MemberProfile>(ids.map((id) => [id, { discordId: id, name: `Membre ${id}`, avatar: null }]));
  }

  async postPodium(channelId: string, view: PodiumView, image: Buffer | null) {
    if (this.failPost) throw this.failPost;
    this.posts.push({ channelId, view, image });
  }
}

export const fakeImages: RlRankImages = {
  rankCard: async (_view, look = DEFAULT_CARD_LOOK) => Buffer.from(`rank:${look}`),
  leaderboard: async (_view, look = DEFAULT_CARD_LOOK) => Buffer.from(`leaderboard:${look}`),
  podium: async (_view, look = DEFAULT_CARD_LOOK) => Buffer.from(`podium:${look}`),
};

export interface RankHarness {
  services: RlRankServices;
  prime: FakePrimePlayers;
  links: FakeLinks;
  config: FakeRankConfig;
  podiums: FakePodiums;
  rewards: FakeRewards;
  roles: FakeRoles;
  discord: FakeRankDiscord;
  minted: { discordId: string; amount: number; reason: string }[];
  logs: { level: string; title: string; message: string }[];
  clock: { now: Date };
  failMintFor: Set<string>;
  observed: RankedMember[][];
  looks: Map<string, CardLook>;
}

export function rankHarness(
  options: { token?: string | null; now?: Date; shared?: RankHarness; cardLook?: (userId: string) => Promise<CardLook> } = {},
): RankHarness {
  const prime = options.shared?.prime ?? new FakePrimePlayers();
  const links = options.shared?.links ?? new FakeLinks();
  const config = options.shared?.config ?? new FakeRankConfig();
  const podiums = options.shared?.podiums ?? new FakePodiums();
  const rewards = options.shared?.rewards ?? new FakeRewards();
  const roles = new FakeRoles();
  const discord = options.shared?.discord ?? new FakeRankDiscord();
  const minted: RankHarness['minted'] = options.shared?.minted ?? [];
  const logs: RankHarness['logs'] = [];
  const clock = { now: options.now ?? MONDAY_10H_PARIS };
  const failMintFor = new Set<string>();
  const observed: RankedMember[][] = [];
  const looks = new Map<string, CardLook>();
  const log: RlLogger = (level, title, message) => logs.push({ level, title, message });
  const services = createRlRankServices({
    token: options.token === undefined ? 'secret-token' : options.token,
    prime,
    links,
    config,
    podiums,
    rewards,
    roles,
    discord,
    images: fakeImages,
    mint: async (discordId, amount, reason) => {
      if (failMintFor.has(discordId)) throw new Error('compte joueur introuvable');
      minted.push({ discordId, amount, reason });
    },
    log,
    now: () => clock.now,
    sleep: async () => {},
    observeRanks: (members) => observed.push(members),
    cardLook: options.cardLook ?? (async (userId) => {
      if (userId === 'lecture-impossible') throw new Error('base injoignable');
      return looks.get(userId) ?? DEFAULT_CARD_LOOK;
    }),
  });
  return { services, prime, links, config, podiums, rewards, roles, discord, minted, logs, clock, failMintFor, observed, looks };
}

export function baseline(takenAt: number, doublesMmr: number, wins: number, mvps: number): PlayerSnapshot {
  return { takenAt, wins, mvps, ranks: [{ playlist: 'doubles', tier: 10, division: 1, mmr: doublesMmr, matches: 0, winStreak: 0 }] };
}
