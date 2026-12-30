import type { RocketLeagueSettingsView } from './admin-sections.types';

export type AdminResult<T = { ok: true }> =
  | { ok: true; data: T }
  | { ok: false; status: number; error: string };

export type AdminUsersSort = 'activity' | 'messages' | 'voice' | 'level' | 'money';

export interface AdminUserRow {
  discordId: string;
  name: string;
  lvl: number;
  money: number;
  activityPoints: number;
  totalMsg: number;
  voiceTime: number;
  dailyStreak: number;
}

export interface AdminUsersView {
  users: AdminUserRow[];
}

export interface EconomyDayRow {
  date: string;
  mint: number;
  burn: number;
  transfer: number;
  count: number;
}

export interface EconomyReasonRow {
  reason: string;
  flow: 'mint' | 'burn' | 'transfer' | string;
  total: number;
  count: number;
}

export interface EconomyOverviewView {
  days: number;
  supply: number;
  distribution: {
    holders: number;
    median: number;
    p90: number;
    max: number;
    min: number;
    topDecileShare: number;
  };
  byDay: EconomyDayRow[];
  byReason: EconomyReasonRow[];
}

export interface PayrollConfigView {
  enabled: boolean;
  budgetPerActive: number;
  smicPercent: number;
  qualificationThreshold: number;
}

export interface PayrollPreviewSlip {
  userId: string;
  name: string;
  points: number;
  share: number;
  base: number;
  variable: number;
  total: number;
}

export interface PayrollPreviewView {
  params: {
    budgetPerActive: number;
    smicPercent: number;
    qualificationThreshold: number;
  };
  scored: number;
  qualified: number;
  totalPaid: number;
  median: number;
  min: number;
  max: number;
  slips: PayrollPreviewSlip[];
}

export interface ActivityRolesView {
  enabled: boolean;
  activeThresholdPercent: number;
  regularThresholdPercent: number;
  roleIds: {
    podium: string | null;
    active: string | null;
    regular: string | null;
    inactive: string | null;
  };
  roles: {
    podium: string | null;
    active: string | null;
    regular: string | null;
    inactive: string | null;
  };
}

export interface AdminQuizQuestionView {
  id: string;
  theme: string;
  subtheme: string | null;
  question: string;
  choices: string[];
  answer: number;
  image: string | null;
  picks: number;
  answered: number;
  correct: number;
}

export interface AdminQuizView {
  active: boolean;
  activeUntil: string | null;
  participants: number;
  answered: number;
  questions: AdminQuizQuestionView[];
}

export const ARCADE_GAME_KEYS = [
  'shifumi',
  'puissance4',
  'morpion',
  'battle',
  'bingo',
  'justePrix',
  'avalanche',
  'enigme',
] as const;

export type ArcadeGameKey = (typeof ARCADE_GAME_KEYS)[number];

export interface ArcadeGameRow {
  key: ArcadeGameKey;
  enabled: boolean;
  totalGames: number;
}

export interface AdminArcadeView {
  enabled: boolean;
  games: ArcadeGameRow[];
  schedule: {
    days: string[];
    games: Record<string, string | undefined>;
  };
  bingo: {
    active: boolean;
    nextSpawnAt: string | null;
    guessCount: number;
    cooldownSeconds: number;
    maxCooldownSeconds: number;
  };
  justePrix: {
    active: boolean;
    endsAt: string | null;
    nextSpawnAt: string | null;
    guessCount: number;
  };
  avalanche: {
    active: boolean;
    registrationEndsAt: string | null;
    playerCount: number;
    eliminatedCount: number;
  };
  enigme: {
    active: boolean;
    type: string | null;
    endsAt: string | null;
    nextSpawnAt: string | null;
    solverCount: number;
    attemptCount: number;
  };
}

export interface AdminBingoAttemptsFix {
  userId: string;
  name: string;
  wins: number;
  before: number;
  after: number;
  ceiling: number;
}

export interface AdminBingoHistory {
  wonGames: number;
  unwonGamesBound: number;
  unwonSince: string;
}

export interface AdminBingoAttemptsRepairView {
  applied: boolean;
  history: AdminBingoHistory;
  fixes: AdminBingoAttemptsFix[];
}

export interface AdminGameForumView {
  hubChannelId: string | null;
  hubChannelName: string | null;
  forumChannelId: string | null;
  forumName: string | null;
  quizThreadName: string | null;
  bingoThreadName: string | null;
  arcadeThreadName: string | null;
  justePrixThreadName: string | null;
  avalancheThreadName: string | null;
  enigmeThreadName: string | null;
  announceChannelId: string | null;
  announceChannelName: string | null;
  scheduleChannelId: string | null;
  scheduleChannelName: string | null;
  pingRoleNames: Record<string, string | null>;
}

export type ExpeditionTier = 'sentier' | 'falaise' | 'sommet';

export interface AdminPeakHuntersView {
  enabled: boolean;
  spawnChannel: string | null;
  notificationChannel: string | null;
  raidChannel: string | null;
  mountainsCount: number;
  dailyMountain: { date?: string; mountainId: string } | null;
  spawnsToday: number;
  nextSpawns: string[];
  activeSpawns: number;
}

export interface AdminPartyParticipant {
  id: string;
  name: string;
}

export interface AdminPartyEventView {
  id: string;
  name: string;
  game: string;
  dateTime: string;
  maxSlots: number;
  status: string;
  image: string | null;
  participants: AdminPartyParticipant[];
}

export interface AdminPartyView {
  channelId: string | null;
  defaultRoleId: string | null;
  events: AdminPartyEventView[];
}

export interface AdminChatGamingItem {
  id: string;
  name: string;
  description: string | null;
  color: string | null;
  image: string | null;
}

export interface AdminChatGamingView {
  enabled: boolean;
  channelId: string | null;
  games: AdminChatGamingItem[];
}

export interface AdminPersonalityTestSession {
  testId: string;
  subject: string;
  createdAt: string;
}

export interface AdminPersonalityTestView {
  channelId: string | null;
  sessions: AdminPersonalityTestSession[];
}

export interface AdminVoiceJoinChannel {
  id: string;
  name: string;
  nameTemplate: string;
}

export interface AdminVoiceView {
  enabled: boolean;
  notificationChannelId: string | null;
  joinChannels: AdminVoiceJoinChannel[];
}

export interface AdminFeaturesConfigView {
  quiz: { enabled: boolean };
  general: {
    prefix: string;
    primaryColor: string;
    welcomeChannelId: string | null;
    commandesChannelId: string | null;
    arcadeChannelId: string | null;
  };
  'peak-hunters': {
    enabled: boolean;
    spawnChannelId: string | null;
    notificationChannelId: string | null;
    raidChannelId: string | null;
    activityPacksChannelId: string | null;
  };
  'chat-gaming': { enabled: boolean; channelId: string | null };
  party: { enabled: boolean; channelId: string | null; defaultRoleId: string | null };
  birthday: { enabled: boolean; channelId: string | null };
  suggestion: { enabled: boolean; channelIds: string[] };
  leveling: { enabled: boolean; taux: number; notifLevelUp: boolean };
  'personality-test': { channelId: string | null };
  'rocket-league': RocketLeagueSettingsView;
}

export type AdminFeatureKey = keyof AdminFeaturesConfigView;
