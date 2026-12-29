import type { CardLook } from '../../shared/visual-identity/card-look';

export type RankedPlaylist = 'duel' | 'doubles' | 'standard';

export interface PrimeSkillRow {
  Playlist: number;
  Tier: number;
  Division: number;
  MMR: number;
  MatchesPlayed?: number;
  WinStreak?: number;
}

export interface PrimePlayerSkills {
  PlayerID: string;
  Skills: PrimeSkillRow[] | null;
}

export interface PrimeResolvedUser {
  AccountID: string;
  DisplayName: string | null;
}

export type PrimeStat = 'Wins' | 'MVPs';

export interface PrimePlayersApi {
  resolveUser(name: string): Promise<PrimeResolvedUser | null>;
  getPlayersSkills(playerIds: string[]): Promise<PrimePlayerSkills[]>;
  getStatValue(playerId: string, stat: PrimeStat): Promise<number | null>;
}

export interface PlaylistRank {
  playlist: RankedPlaylist;
  tier: number;
  division: number;
  mmr: number;
  matches: number;
  winStreak: number;
}

export interface PlayerTotals {
  wins: number | null;
  mvps: number | null;
}

export interface PlayerSnapshot extends PlayerTotals {
  takenAt: number;
  ranks: PlaylistRank[];
}

export interface RlLink {
  discordId: string;
  accountId: string;
  epicName: string;
  linkedAt: number;
  baseline: PlayerSnapshot | null;
}

export type LinkOutcome = 'linked' | 'taken';

export interface RlLinkStore {
  findByDiscordId(discordId: string): Promise<RlLink | null>;
  findAll(): Promise<RlLink[]>;
  link(link: Omit<RlLink, 'baseline'>): Promise<LinkOutcome>;
  unlink(discordId: string): Promise<RlLink | null>;
  saveBaseline(discordId: string, accountId: string, snapshot: PlayerSnapshot): Promise<void>;
}

export type PodiumCategory = 'wins' | 'mmr' | 'mvp';

export type PodiumRewards = Record<PodiumCategory, number[]>;

export interface PodiumEntry {
  discordId: string;
  epicName: string;
  value: number;
  detail: string | null;
  reward: number;
  alreadyRewarded: boolean;
}

export interface PodiumCategoryResult {
  category: PodiumCategory;
  entries: PodiumEntry[];
}

export interface WeeklyPodium {
  week: string;
  fromS: number;
  toS: number;
  participants: number;
  categories: PodiumCategoryResult[];
}

export interface AccountSnapshot {
  accountId: string;
  snapshot: PlayerSnapshot;
}

export interface FrozenPodium extends WeeklyPodium {
  snapshots: AccountSnapshot[];
}

export interface StoredPodium extends FrozenPodium {
  baselinesSaved: boolean;
  rewardsPaid: boolean;
  payAttempts: number;
  postedAt: number | null;
  postAttempts: number;
}

export interface RlPodiumStore {
  find(week: string): Promise<StoredPodium | null>;
  findUnfinished(sinceS: number): Promise<StoredPodium | null>;
  create(podium: FrozenPodium): Promise<boolean>;
  markBaselinesSaved(week: string): Promise<void>;
  markRewardsPaid(week: string): Promise<void>;
  recordPayFailure(week: string): Promise<void>;
  claimPost(week: string, nowS: number): Promise<boolean>;
  releasePost(week: string): Promise<void>;
}

export interface RewardClaim {
  paid: boolean;
  claimedAt: number;
}

export interface RlRewardStore {
  rewardedIn(week: string): Promise<string[]>;
  claim(week: string, discordId: string, category: PodiumCategory, amount: number, nowS: number): Promise<boolean>;
  confirm(week: string, discordId: string): Promise<void>;
  release(week: string, discordId: string): Promise<void>;
  find(week: string, discordId: string): Promise<RewardClaim | null>;
}

export const RANK_GROUP_IDS = ['bronze', 'silver', 'gold', 'platinum', 'diamond', 'champion', 'grand-champion', 'supersonic-legend'] as const;
export type RankGroupId = typeof RANK_GROUP_IDS[number];

export interface RankRoleBinding {
  group: RankGroupId;
  roleId: string;
}

export interface RlRankSettings {
  podiumEnabled: boolean;
  podiumChannelId: string | null;
  podiumMinWins: number;
  podiumRewards: PodiumRewards;
  rankRolesEnabled: boolean;
  rankRoles: RankRoleBinding[];
}

export interface RankRolesStatus {
  at: number;
  changed: number;
  problem: string | null;
}

export interface RlRankConfigStore {
  getRankSettings(): Promise<RlRankSettings>;
  claimRankRolesDay(day: string): Promise<boolean>;
  saveRankRolesStatus(status: RankRolesStatus): Promise<void>;
}

export interface MemberProfile {
  discordId: string;
  name: string;
  avatar: Buffer | null;
}

/** Sans `look`, la DA par défaut : c'est le cas de tout ce qui part sans demandeur (podium du lundi). */
export interface RlRankImages {
  rankCard(view: RankCardView, look?: CardLook): Promise<Buffer>;
  leaderboard(view: LeaderboardView, look?: CardLook): Promise<Buffer>;
  podium(view: PodiumView, look?: CardLook): Promise<Buffer>;
}

export interface RankCardView {
  member: MemberProfile;
  epicName: string;
  ranks: PlaylistRank[];
  totals: PlayerTotals;
}

export interface LeaderboardRow {
  member: MemberProfile;
  epicName: string;
  rank: PlaylistRank;
}

export interface LeaderboardView {
  linkedCount: number;
  playlists: { playlist: RankedPlaylist; rows: LeaderboardRow[] }[];
}

export interface PodiumView {
  podium: WeeklyPodium;
  members: Map<string, MemberProfile>;
  test: boolean;
}

export interface RoleSyncScope {
  stripUnlisted: boolean;
  untouched: Set<string>;
}

export interface RankRolesGateway {
  problem(roleIds: string[]): Promise<string | null>;
  sync(plan: Map<string, string[]>, managedRoleIds: string[], scope: RoleSyncScope): Promise<number>;
}

export interface RlRankDiscord {
  memberProfiles(discordIds: string[]): Promise<Map<string, MemberProfile>>;
  postPodium(channelId: string, view: PodiumView, image: Buffer | null): Promise<void>;
}
