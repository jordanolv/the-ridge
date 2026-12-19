export type RlGatewayPlaylist = 'duel' | 'doubles' | 'standard';
export type RlGatewayPodiumCategory = 'wins' | 'mmr' | 'mvp';
export type RlGatewayTournamentAction = 'join' | 'second' | 'leave';
export type RlGatewayRanksStatus = 'ok' | 'disabled' | 'unavailable';

export interface RlGatewayPlaylistRank {
  playlist: RlGatewayPlaylist;
  label: string;
  format: string;
  tier: number;
  division: number;
  tierLabel: string;
  divisionLabel: string | null;
  groupId: string | null;
  color: string;
  mmr: number;
  winStreak: number;
  matches: number | null;
}

export interface RlGatewayRankedMember {
  discordId: string;
  epicName: string;
  ranks: RlGatewayPlaylistRank[];
}

export interface RlGatewayRanksSnapshot {
  status: RlGatewayRanksStatus;
  linkedCount: number;
  myLink: { epicName: string } | null;
  myRanks: RlGatewayPlaylistRank[];
  myTotals: { wins: number | null; mvps: number | null } | null;
  members: RlGatewayRankedMember[];
}

export interface RlGatewayPodiumEntry {
  discordId: string;
  epicName: string;
  value: number;
  detail: string | null;
  reward: number;
  alreadyRewarded: boolean;
}

export interface RlGatewayPodiumCategoryData {
  category: RlGatewayPodiumCategory;
  title: string;
  entries: RlGatewayPodiumEntry[];
}

export interface RlGatewayPodium {
  week: string;
  fromS: number;
  toS: number;
  participants: number;
  categories: RlGatewayPodiumCategoryData[];
}

export interface RlGatewayTournament {
  id: string;
  title: string;
  mode: string;
  teamSize: number;
  startTime: number;
  secondChanceTime: number | null;
  estimated: boolean;
  announcedAt: number | null;
  announcementChannelId: string | null;
  announcementMessageId: string | null;
  announcementDeleted: boolean;
  participants: string[];
  secondChanceParticipants: string[];
}

export interface RlGatewayShopExpiration {
  label: string;
  endsAtS: number;
}

export interface RlGatewayShopItem {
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
  endDateS: number | null;
  durationLabel: string | null;
  hasImage: boolean;
}

export interface RlGatewayShopSection {
  index: number;
  title: string;
  priceRange: string | null;
  expirations: RlGatewayShopExpiration[];
  items: RlGatewayShopItem[];
}

export interface RlGatewayShopSnapshot {
  id: string;
  day: string;
  takenAtS: number;
  endsAtS: number | null;
  sections: RlGatewayShopSection[];
}

export interface RlGatewayAccessSettings {
  tournamentsChannelId: string | null;
  shopChannelId: string | null;
  podiumChannelId: string | null;
  filters: { modes: string[]; teamSizes: number[] };
}

export type RlGatewayRegistrationResult =
  | { ok: true; tournament: RlGatewayTournament }
  | { ok: false; reason: 'unknown' | 'closed' | 'second-chance-closed' | 'no-second-chance' };

export interface RlGatewayImage {
  data: Buffer;
  contentType: string;
}

export interface RlActivityGateway {
  primeEnabled(): boolean;
  getAccessSettings(): Promise<RlGatewayAccessSettings>;
  loadRanks(viewerId: string): Promise<RlGatewayRanksSnapshot>;
  loadLatestPodium(): Promise<RlGatewayPodium | null>;
  loadActiveTournaments(nowS: number, filters: { modes: string[]; teamSizes: number[] }): Promise<RlGatewayTournament[]>;
  findTournament(tournamentId: string): Promise<RlGatewayTournament | null>;
  registerTournament(tournamentId: string, userId: string, action: RlGatewayTournamentAction): Promise<RlGatewayRegistrationResult>;
  syncTournamentAnnouncement(tournamentId: string): Promise<void>;
  loadLatestShop(nowS: number): Promise<RlGatewayShopSnapshot | null>;
  loadShopItemImage(snapshotId: string, sectionIndex: number, itemIndex: number): Promise<RlGatewayImage | null>;
  displayNames(discordIds: string[]): Promise<Map<string, string>>;
}
