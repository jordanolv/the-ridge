/** Contrat entre le serveur et l'Activity Discord (`activity/`), qui importe ces types tels quels. */

import type { ActivityLaunchTarget } from './activity-views';

export interface ActivityLaunchContext {
  target: ActivityLaunchTarget | null;
}

export interface ActivityConfig {
  clientId: string;
  mapboxToken: string | null;
}

export interface ActivityUser {
  id: string;
  username: string;
  displayName: string;
}

export type ExpeditionTierName = 'sentier' | 'falaise' | 'sommet';

export interface RarityProgress {
  id: string;
  label: string;
  color: string;
  owned: number;
  total: number;
}

export type HomeActionCategory = 'reward' | 'event' | 'party' | 'setup';

export type HomeActionKind =
  | 'daily'
  | 'packs'
  | 'expeditions'
  | 'challenge'
  | 'enigme'
  | 'quiz'
  | 'rl-tournament'
  | 'party'
  | 'rl-link';

export interface HomeActionCard {
  id: string;
  kind: HomeActionKind;
  category: HomeActionCategory;
  priority: number;
  title: string;
  subtitle: string;
  badge?: string;
  targetView: string | null;
  actionLabel?: string;
  discordCommand?: string;
}

export interface HomeEmptyTip {
  id: string;
  title: string;
  detail: string;
  targetView: string | null;
  actionLabel?: string;
  discordCommand?: string;
}

export interface HomeEmptyState {
  variant: 'new-member' | 'caught-up';
  title: string;
  description: string;
  tips: HomeEmptyTip[];
}

export interface HomeSummary {
  user: ActivityUser;
  profile: {
    level: number;
    xp: { current: number; required: number };
    money: number;
    streak: number;
    weeklyPoints: number;
    lastWeekPoints: number;
    packBudget?: { spent: number; cap: number; remaining: number };
  } | null;
  peakHunters: {
    owned: number;
    total: number;
    byRarity: RarityProgress[];
    packs: Record<ExpeditionTierName, number>;
    expeditions: Record<ExpeditionTierName, number>;
    fragments: number;
    fragmentsPerExpedition: number;
  };
  nextParty: PartyCard | null;
  actions: HomeActionCard[];
  emptyState: HomeEmptyState | null;
  latestVersion: string | null;
  availableViews: string[];
}

export type ChangelogSectionType = 'new' | 'update' | 'fix';

export interface ChangelogBlock {
  title: string;
  items: string[];
}

export interface ChangelogSection {
  type: ChangelogSectionType;
  blocks: ChangelogBlock[];
}

export interface ChangelogEntry {
  version: string;
  timestamp: number;
  sections: ChangelogSection[];
}

export type DiscoverFeatureId =
  | 'peak-hunters'
  | 'shop-expeditions'
  | 'parties'
  | 'rocket-league'
  | 'challenges'
  | 'mini-games'
  | 'profile-payroll';

export type DiscoverStatus = 'discover' | 'active';

export interface DiscoverGuideItem {
  id: DiscoverFeatureId;
  title: string;
  summary: string;
  status: DiscoverStatus;
  statusDetail: string;
  discordCommand: string | null;
  targetView: string | null;
  actionLabel: string | null;
}

export interface ChangelogSummary {
  latestVersion: string | null;
  latest: ChangelogEntry | null;
  history: ChangelogEntry[];
  guide: DiscoverGuideItem[];
}

export interface RarityInfo {
  id: string;
  label: string;
  color: string;
}

export interface CollectionMountain {
  id: string;
  label: string;
  altitude: string;
  elevation: number;
  countries: string[];
  flags: string[];
  rarity: string;
  lat: number | null;
  lng: number | null;
  image: string;
  thumbnail: string;
  unlockedAt: number | null;
}

export interface CollectionSummary {
  rarities: RarityInfo[];
  mountains: CollectionMountain[];
}

export type LeaderboardId = 'weekly' | 'voice' | 'messages' | 'streak' | 'mountains';
export type StatUnit = 'points' | 'seconds' | 'messages' | 'days' | 'mountains' | 'parties';

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  value: number;
}

export interface Leaderboard {
  id: LeaderboardId;
  label: string;
  unit: StatUnit;
  entries: LeaderboardEntry[];
  me: LeaderboardEntry | null;
}

export interface StatTotal {
  id: string;
  label: string;
  unit: StatUnit;
  value: number;
  rank: number;
}

export interface GameScore {
  id: string;
  label: string;
  emoji: string;
  wins: number;
  played: number;
}

export interface StatsSummary {
  players: number;
  totals: StatTotal[];
  days: string[];
  voice: number[];
  messages: number[];
  leaderboards: Leaderboard[];
  games: GameScore[];
}

export type PartyStatus = 'pending' | 'started' | 'ended';

export interface PartyCard {
  id: string;
  name: string;
  game: string;
  description: string | null;
  status: PartyStatus;
  startsAt: number;
  startedAt: number | null;
  endedAt: number | null;
  color: string;
  image: string | null;
  maxSlots: number;
  participants: { id: string; name: string }[];
  attended: number;
  joined: boolean;
  rewards: { money: number; xp: number; expeditions: number } | null;
}

export interface PartiesSummary {
  live: PartyCard[];
  upcoming: PartyCard[];
  past: PartyCard[];
  attendedCount: number;
}

export interface PackTierInfo {
  id: ExpeditionTierName;
  label: string;
  description: string;
  color: string;
  cards: number;
  owned: number;
}

export interface ShowCard {
  id: string;
  label: string;
  countries: string[];
  altitude: string;
  elevation: number;
  rarity: string;
  rarityLabel: string;
  color: string;
  image: string;
  lat: number | null;
  lng: number | null;
  isDuplicate: boolean;
  fragmentsGained: number;
  expeditionsAwarded: number;
}

/** Une ouverture de pack jouée en même temps chez tous les joueurs de l'Activity. */
export interface PackShow {
  id: string;
  opener: ActivityUser;
  tier: ExpeditionTierName;
  tierLabel: string;
  tierColor: string;
  cards: ShowCard[];
  startsAt: number;
  skippedAt: number | null;
  speed: ShowSpeed;
  /** Dernier changement de vitesse : l'instant serveur et la position dans l'ouverture à cet instant. */
  paceAnchor: { at: number; t: number } | null;
}

export const SHOW_SPEEDS = [1, 2, 4] as const;
export type ShowSpeed = (typeof SHOW_SPEEDS)[number];

/** `packs` : ce qui reste après celui-ci, pour proposer d'enchaîner depuis le récap. */
export type OpenPackResult = { ok: true; show: PackShow; packs: PackTierInfo[] } | { ok: false; reason: 'no-pack' | 'draw-failed' };

export interface FeedEntry {
  id: string;
  at: number;
  user: ActivityUser;
  tierLabel: string;
  tierColor: string;
  best: { label: string; rarityLabel: string; color: string };
  fresh: number;
  cards: number;
}

export const REACTIONS = ['🔥', '😱', '😭', '👏', '🤯'] as const;
export type ReactionEmoji = (typeof REACTIONS)[number];

export interface LiveReaction {
  id: string;
  user: ActivityUser;
  emoji: ReactionEmoji;
}

export type LiveServerMessage =
  | { type: 'welcome'; serverNow: number; participants: ActivityUser[]; shows: PackShow[]; feed: FeedEntry[] }
  | { type: 'participants'; participants: ActivityUser[] }
  | { type: 'shows'; shows: PackShow[] }
  | { type: 'reaction'; reaction: LiveReaction }
  | { type: 'feed'; entry: FeedEntry }
  | { type: 'launch' };

export type LiveClientMessage =
  | { type: 'join'; token: string; instanceId: string; guildId: string | null; channelId: string | null }
  | { type: 'react'; emoji: ReactionEmoji }
  | { type: 'skip'; showId: string }
  | { type: 'speed'; showId: string; speed: ShowSpeed };
