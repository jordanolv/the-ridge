export type RocketLeagueSection = 'ranks' | 'tournaments' | 'kickoff' | 'shop';
export type RlRankedPlaylist = 'duel' | 'doubles' | 'standard';
export type RlRanksStatus = 'ok' | 'disabled' | 'unavailable';
export type RlShopStatus = 'ok' | 'empty' | 'expired' | 'restricted';
export type RlPodiumCategory = 'wins' | 'mmr' | 'mvp';
export type RlTournamentAction = 'join' | 'second' | 'leave';

export interface RlPlaylistRankInfo {
  playlist: RlRankedPlaylist;
  label: string;
  format: string;
  tier: number;
  tierLabel: string;
  divisionLabel: string | null;
  groupId: string | null;
  color: string;
  mmr: number;
  winStreak: number;
  matches: number | null;
}

export interface RlStandingRow {
  rank: number;
  discordId: string;
  displayName: string;
  epicName: string;
  tier: number;
  tierLabel: string;
  divisionLabel: string | null;
  groupId: string | null;
  color: string;
  mmr: number;
}

export interface RlPlaylistStanding {
  playlist: RlRankedPlaylist;
  label: string;
  format: string;
  rows: RlStandingRow[];
  me: RlStandingRow | null;
  totalRanked: number;
}

export interface RlMyRanks {
  linked: boolean;
  epicName: string | null;
  ranks: RlPlaylistRankInfo[];
  bestRank: RlPlaylistRankInfo | null;
  totals: { wins: number | null; mvps: number | null } | null;
}

export interface RlPodiumEntryInfo {
  place: number;
  discordId: string;
  displayName: string;
  epicName: string;
  value: number;
  valueLabel: string;
  detail: string | null;
  reward: number;
  alreadyRewarded: boolean;
}

export interface RlPodiumCategoryInfo {
  category: RlPodiumCategory;
  title: string;
  entries: RlPodiumEntryInfo[];
}

export interface RlWeeklyPodiumInfo {
  week: string;
  fromAt: number;
  toAt: number;
  participants: number;
  categories: RlPodiumCategoryInfo[];
}

export interface RlParticipant {
  id: string;
  name: string;
}

export interface RlTournamentSession {
  startsAt: number;
  open: boolean;
  joined: boolean;
  participants: RlParticipant[];
}

export interface RlTournamentCard {
  id: string;
  title: string;
  mode: string;
  teamSize: number;
  estimated: boolean;
  announced: boolean;
  main: RlTournamentSession;
  secondChance: RlTournamentSession | null;
  canLeave: boolean;
}

export interface RlShopExpirationGroup {
  label: string;
  endsAt: number;
}

export interface RlShopItemCard {
  index: number;
  name: string;
  unknownNameNote: string | null;
  kind: string | null;
  rarity: string | null;
  rarityLabel: string | null;
  rarityColor: string;
  paint: string | null;
  paintHex: string | null;
  extraItems: number;
  priceText: string;
  inCredits: boolean;
  featured: boolean;
  endsAt: number | null;
  durationLabel: string | null;
  image: string | null;
}

export interface RlShopSectionInfo {
  index: number;
  title: string;
  priceRange: string | null;
  expirations: RlShopExpirationGroup[];
  items: RlShopItemCard[];
}

export interface RlShopInfo {
  status: RlShopStatus;
  snapshotId: string | null;
  day: string | null;
  takenAt: number | null;
  endsAt: number | null;
  expired: boolean;
  sections: RlShopSectionInfo[];
}

export interface RocketLeagueSummary {
  serverNow: number;
  primeEnabled: boolean;
  ranksStatus: RlRanksStatus;
  linkedCount: number;
  me: RlMyRanks;
  standings: RlPlaylistStanding[];
  podium: RlWeeklyPodiumInfo | null;
  podiumRestricted: boolean;
  tournamentsRestricted: boolean;
  tournaments: RlTournamentCard[];
  shop: RlShopInfo;
}

export type RlRegistrationFailureReason = 'unknown' | 'closed' | 'second-chance-closed' | 'no-second-chance' | 'forbidden';

export type RlRegistrationResponse =
  | { ok: true; tournament: RlTournamentCard }
  | { ok: false; reason: RlRegistrationFailureReason; message: string };
