/** Contrat entre le serveur et l'Activity Discord (`activity/`), qui importe ces types tels quels. */

import type { ActivityLaunchTarget } from './activity-views';

export interface ActivityLaunchContext {
  target: ActivityLaunchTarget | null;
}

export interface ActivityBranding {
  brandName: string;
  displayName: string;
  refugeDefaultName: string;
  currencyName: string;
  currencySymbol: string;
}

export interface ActivityFeatures {
  rocketLeague: boolean;
}

export interface ActivityConfig {
  clientId: string;
  mapboxToken: string | null;
  branding: ActivityBranding;
  features: ActivityFeatures;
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
  /** Vérifié côté serveur à chaque chargement ; ne sert qu'à afficher l'onglet Admin, chaque route admin revérifie. */
  isAdmin: boolean;
  tcgEnabled: boolean;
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

/** Ce que toute collection expose d'une carte : `unlockedAt` à `null` = pas encore découverte. */
export interface CollectionItem {
  id: string;
  label: string;
  rarity: string;
  image: string;
  thumbnail: string;
  unlockedAt: number | null;
}

export interface CollectionMountain extends CollectionItem {
  altitude: string;
  elevation: number;
  countries: string[];
  flags: string[];
  lat: number | null;
  lng: number | null;
}

export interface CollectionOwner {
  id: string;
  displayName: string;
  self: boolean;
}

export interface CollectionSummary {
  collection: { id: string; label: string };
  owner: CollectionOwner;
  notice: 'member-unavailable' | null;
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

export type StatsPeriod = '7d' | '30d' | 'all';

/**
 * Ce que couvre un chiffre de la page Stats : la période choisie, toute l'histoire du
 * membre (`lifetime`, la base n'a pas de date pour ce compteur), ou un état du moment
 * (`current` : série en cours, points de la semaine).
 */
export type StatScope = 'period' | 'lifetime' | 'current';

export type StatsGranularity = 'day' | 'week' | 'month';

export interface StatsMember {
  id: string;
  displayName: string;
  avatarUrl: string;
}

export interface StatsMembers {
  members: StatsMember[];
}

export interface StatTotal {
  id: string;
  label: string;
  unit: StatUnit;
  value: number;
  rank: number;
  scope: StatScope;
}

export interface ScopedLeaderboard extends Leaderboard {
  scope: StatScope;
}

export interface GameScore {
  id: string;
  label: string;
  emoji: string;
  wins: number;
  played: number;
}

export interface StatsSummary {
  period: StatsPeriod;
  member: StatsMember & { self: boolean };
  players: number;
  totals: StatTotal[];
  /** Début de chaque colonne des graphiques (`YYYY-MM-DD`, Paris), du plus ancien au plus récent. */
  buckets: string[];
  granularity: StatsGranularity;
  voice: number[];
  messages: number[];
  leaderboards: ScopedLeaderboard[];
  /** Compteurs d'arcade cumulés depuis toujours : la base ne date pas les parties jouées. */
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
/** `busy` : la même demande est encore en cours de tirage, à renvoyer avec la même clé. */
export type OpenPackResult = { ok: true; show: PackShow; packs: PackTierInfo[] } | { ok: false; reason: 'no-pack' | 'draw-failed' | 'interrupted' | 'busy' };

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

export type ActivityShopCategoryId = 'packs' | 'cosmetics';

export interface ShopCategoryInfo {
  id: ActivityShopCategoryId;
  label: string;
}

export interface ShopVariantInfo {
  id: string;
  label: string;
  color: string;
  secondaryColor?: string;
}

export interface ShopRentalInfo {
  variantId: string | null;
  variantLabel: string | null;
  expiresAt: number;
}

export interface ShopItemInfo {
  id: string;
  category: ActivityShopCategoryId;
  label: string;
  description: string;
  price: number;
  durationDays: number | null;
  soon: boolean;
  packTier: ExpeditionTierName | null;
  packCards: number | null;
  ownedPacks: number | null;
  colorPicker: boolean;
  variants: ShopVariantInfo[];
  activeRental: ShopRentalInfo | null;
  /** Design de carte vendu à vie : un seul achat, `owned` une fois acheté. */
  forever: { themeId: string; owned: boolean } | null;
  ascensionSkin?: { id: string; owned: boolean };
}

export interface ShopPackBudget {
  spent: number;
  remaining: number;
  limit: number;
  resetAt: number;
}

export interface ShopWalletInfo {
  balance: number;
  packBudget: ShopPackBudget;
}

export interface ShopSummary {
  open: boolean;
  wallet: ShopWalletInfo;
  maxQuantity: number;
  supportsGradient: boolean;
  categories: ShopCategoryInfo[];
  items: ShopItemInfo[];
  colorPresets: ShopVariantInfo[];
  packStock: Record<ExpeditionTierName, number>;
  activeCardTheme: string | null;
  packsReplacedByTcg: boolean;
}

export type ShopBuyFailureReason = 'closed' | 'soon' | 'item' | 'variant' | 'limit' | 'funds' | 'grant' | 'busy' | 'owned';

export type ShopBuyResult =
  | {
      ok: true;
      replayed: boolean;
      itemId: string;
      itemLabel: string;
      category: ActivityShopCategoryId;
      variantId: string | null;
      variantLabel: string | null;
      quantity: number;
      total: number;
      expiresAt: number | null;
      forever: boolean;
      ascensionSkin?: string;
      packTier: ExpeditionTierName | null;
      wallet: ShopWalletInfo;
      packStock: Record<ExpeditionTierName, number>;
    }
  | {
      ok: false;
      reason: ShopBuyFailureReason;
      wallet?: ShopWalletInfo;
    };

export interface ExpeditionTierOdds {
  rarity: string;
  label: string;
  color: string;
  chance: number;
}

export interface ExpeditionTierInfo {
  id: ExpeditionTierName;
  label: string;
  description: string;
  color: string;
  tickets: number;
  opened: number;
  odds: ExpeditionTierOdds[];
}

export interface DailyMountainStatus {
  date: string;
  id: string;
  label: string;
  altitude: string;
  countries: string[];
  flags: string[];
  rarity: string;
  rarityLabel: string;
  color: string;
  image: string;
  owned: boolean;
  rewardClaimed: boolean;
  duplicateFragments: number;
  voiceSecondsToday: number;
  unlockSecondsRequired: number;
}

export interface ActiveRaidStatus {
  mountainId: string;
  mountainLabel: string;
  altitude: string;
  rarity: string;
  rarityLabel: string;
  color: string;
  image: string;
  currentHp: number;
  maxHp: number;
  endsAt: number;
  participants: number;
  userContribution: number;
}

export interface ExpeditionsSummary {
  tiers: ExpeditionTierInfo[];
  fragments: number;
  fragmentsPerExpedition: number;
  totalUnlocked: number;
  totalMountains: number;
  dailyMountain: DailyMountainStatus | null;
  activeRaid: ActiveRaidStatus | null;
}

export interface ExpeditionResultCard {
  id: string;
  label: string;
  altitude: string;
  countries: string[];
  flags: string[];
  rarity: string;
  rarityLabel: string;
  color: string;
  image: string;
  isDuplicate: boolean;
  fragmentsGained: number;
  expeditionsAwarded: number;
}

export const MAX_EXPEDITIONS_PER_LAUNCH = 10;

export const isExpeditionCount = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 1 && (value as number) <= MAX_EXPEDITIONS_PER_LAUNCH;

export interface ExpeditionBatchSummary {
  count: number;
  discoveries: number;
  duplicates: number;
  fragmentsGained: number;
  expeditionsAwarded: number;
}

/** `card` reste le tirage mis en avant (le seul quand `count = 1`) ; `cards` liste tout le lot dans l'ordre du tirage. */
export type LaunchExpeditionResult =
  | {
      ok: true;
      replayed: boolean;
      tier: ExpeditionTierName;
      tierLabel: string;
      tierColor: string;
      card: ExpeditionResultCard;
      cards: ExpeditionResultCard[];
      batch: ExpeditionBatchSummary;
      tickets: Record<ExpeditionTierName, number>;
      fragments: number;
      fragmentsPerExpedition: number;
      totalUnlocked: number;
      totalMountains: number;
    }
  | {
      ok: false;
      reason: 'no-ticket' | 'draw-failed';
    };
