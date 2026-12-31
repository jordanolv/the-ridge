import type { FormatConfig, GameSummary, PhaseKind, Side, Stage, StandingStatus, Tiebreak } from './formats/format.types';

export type { FormatConfig, GameSummary, PhaseKind, Side, Stage, StandingStatus, Tiebreak };

export type ArenaEditionStatus = 'registration' | 'running' | 'awards' | 'finished' | 'cancelled';

export interface ArenaRewards {
  champion: number;
  finalist: number;
  semifinalist: number;
}

export interface ArenaGameStatsLine {
  [stat: string]: number;
}

export interface ArenaGame {
  index: number;
  score: [number, number];
  overtime: boolean;
  stats: Record<Side, ArenaGameStatsLine>;
}

export interface ArenaActivityTarget {
  view: string;
  params: Record<string, string>;
}

export interface ArenaDisciplineView {
  id: string;
  activity: ArenaActivityTarget;
  name: string;
  emoji: string;
  tagline: string;
  participant: { one: string; many: string };
  profileTab: string;
  gameLabel: string;
  statRows: { key: string; label: string }[];
}

export interface ArenaEntrantView<Profile = unknown> {
  id: string;
  name: string;
  isBot: boolean;
  isMe: boolean;
  profile: Profile;
}

export type ArenaSlotView<Profile = unknown> = { kind: 'entrant'; entrant: ArenaEntrantView<Profile> } | { kind: 'pending'; from: string } | { kind: 'hidden'; from: string };

export type ArenaMatchState = 'scheduled' | 'unseen' | 'revealed' | 'skipped';

export interface ArenaMatchView<Profile = unknown> {
  id: string;
  code: string;
  phase: number;
  stage: Stage;
  round: number;
  slot: number;
  bestOf: number;
  pool?: string;
  bye?: boolean;
  a: ArenaSlotView<Profile>;
  b: ArenaSlotView<Profile>;
  state: ArenaMatchState;
  watchable: boolean;
  mine: boolean;
  wins?: [number, number];
  winner?: Side;
  games?: GameSummary[];
}

export interface ArenaRoundView<Profile = unknown> {
  stage: Stage;
  index: number;
  name: string;
  bestOf: number;
  resolvesAt: string | null;
  resolved: boolean;
  matches: ArenaMatchView<Profile>[];
  concealed: boolean;
}

export interface ArenaStandingView<Profile = unknown> {
  entrant: ArenaEntrantView<Profile>;
  wins: number;
  losses: number;
  status: StandingStatus;
  behind: boolean;
  gamesWon: number;
  gamesLost: number;
  buchholz: number;
}

export type ArenaSectionLayout = 'rounds' | 'bracket';

export interface ArenaTableView {
  qualifying: number | null;
  qualifyingTo: string | null;
  recordTarget: number | null;
  tiebreaks: { key: Tiebreak; label: string }[];
  ranks: 'record' | 'position';
}

export interface ArenaSectionView<Profile = unknown> {
  key: string;
  title: string;
  layout: ArenaSectionLayout;
  rounds: ArenaRoundView<Profile>[];
  standings: ArenaStandingView<Profile>[] | null;
  table: ArenaTableView | null;
}

export interface ArenaPhaseView<Profile = unknown> {
  index: number;
  kind: PhaseKind;
  name: string;
  summary: string;
  sections: ArenaSectionView<Profile>[];
}

export interface ArenaStepView {
  index: number;
  name: string;
  resolvesAt: string;
  resolved: boolean;
}

export interface ArenaPodiumView<Profile = unknown> {
  champion: ArenaEntrantView<Profile> | null;
  finalist: ArenaEntrantView<Profile> | null;
  third: ArenaEntrantView<Profile> | null;
  fourth: ArenaEntrantView<Profile> | null;
}

export interface ArenaLeaderRow<Profile = unknown> {
  entrant: ArenaEntrantView<Profile>;
  value: number;
}

export interface ArenaLeaderboard<Profile = unknown> {
  key: string;
  title: string;
  emoji: string;
  unit: string;
  rows: ArenaLeaderRow<Profile>[];
}

export interface ArenaLeaderboards<Profile = unknown> {
  scope: 'revealed' | 'all';
  podium: ArenaPodiumView<Profile>;
  boards: ArenaLeaderboard<Profile>[];
}

export interface ArenaEditionView<Profile = unknown> {
  id: string;
  discipline: string;
  number: number;
  status: ArenaEditionStatus;
  startsAt: string;
  size: number;
  fillBots: boolean;
  format: FormatConfig;
  formatSummary: string;
  settingsSummary: string[];
  rewards: ArenaRewards;
  entrants: ArenaEntrantView<Profile>[];
  schedule: ArenaStepView[];
  phases: ArenaPhaseView<Profile>[];
  nextEventAt: string | null;
  awardsAt: string | null;
}

export interface ArenaHallEntry<Profile = unknown> {
  editionId: string;
  number: number;
  finishedAt: string;
  champion: ArenaEntrantView<Profile> | null;
  finalist: ArenaEntrantView<Profile> | null;
  hidden: boolean;
}

export interface ArenaProfileRecord<Profile = unknown> {
  name: string;
  profile: Profile;
  updatedAt: string;
}

export interface ArenaSummary<Profile = unknown> {
  now: string;
  discipline: ArenaDisciplineView;
  edition: ArenaEditionView<Profile> | null;
  board: ArenaEditionView<Profile> | null;
  me: {
    profile: ArenaProfileRecord<Profile> | null;
    defaultName: string;
    registered: boolean;
    antiSpoiler: boolean;
  };
  leaderboards: ArenaLeaderboards<Profile> | null;
  hallOfFame: ArenaHallEntry<Profile>[];
}

export interface ArenaMatchDetail<Profile = unknown, Replay extends ArenaGame = ArenaGame> {
  match: ArenaMatchView<Profile>;
  title: string;
  a: ArenaEntrantView<Profile>;
  b: ArenaEntrantView<Profile>;
  games: Replay[];
}

export interface ArenaSpotlight {
  discipline: ArenaDisciplineView;
  editionId: string;
  number: number;
  status: Extract<ArenaEditionStatus, 'registration' | 'running' | 'awards'>;
  startsAt: string;
  nextEventAt: string | null;
  entrants: number;
  size: number;
  registered: boolean;
  unseenMatches: number;
}

export type ArenaFailureReason = 'no-edition' | 'closed' | 'full' | 'no-profile' | 'invalid-profile' | 'unknown-match' | 'not-played' | 'hidden';

export type ArenaActionResult<T> = { ok: true; data: T } | { ok: false; reason: ArenaFailureReason; message: string };

export interface ArenaRecurrence {
  enabled: boolean;
  registrationDays: number;
}

export interface ArenaChannelSettings {
  enabled: boolean;
  categoryId: string | null;
  archiveCategoryId: string | null;
  deleteAfterDays: number;
}

export interface ArenaLaunchInput<Settings = unknown> {
  startsAt: string;
  size: number;
  fillBots: boolean;
  matchHours: number[];
  format: FormatConfig;
  settings: Settings;
  rewards: ArenaRewards;
}

export interface ArenaAdminSettings<Settings = unknown> {
  announceChannelId: string | null;
  channel: ArenaChannelSettings;
  recurrence: ArenaRecurrence;
  defaults: ArenaLaunchInput<Settings>;
}

export type ArenaChannelStatus = 'creating' | 'dedicated' | 'fallback' | 'lost' | 'archived' | 'deleted';

export interface ArenaAdminChannel {
  status: ArenaChannelStatus;
  channelId: string | null;
  reason: string | null;
}

export interface ArenaChannelCleanup {
  status: 'none' | 'done' | 'pending';
  reason: string | null;
  keptCategory: boolean;
}

export interface ArenaAdminEdition<Settings = unknown> {
  id: string;
  number: number;
  status: ArenaEditionStatus;
  startsAt: string;
  size: number;
  fillBots: boolean;
  matchHours: number[];
  format: FormatConfig;
  formatSummary: string;
  settings: Settings;
  settingsSummary: string[];
  rewards: ArenaRewards;
  humans: { id: string; name: string }[];
  schedule: ArenaStepView[];
  nextEventAt: string | null;
  rewardsPaid: boolean;
  channel: ArenaAdminChannel | null;
}

export interface ArenaSettingField {
  key: string;
  label: string;
  options: { value: string | number | boolean; label: string }[];
}

export interface ArenaAdminDiscipline extends ArenaDisciplineView {
  settingFields: ArenaSettingField[];
  defaultSize: number;
}

export interface ArenaAdminView<Settings = unknown> {
  discipline: ArenaAdminDiscipline;
  settings: ArenaAdminSettings<Settings>;
  current: ArenaAdminEdition<Settings> | null;
  nextRecurrenceAt: string | null;
  history: { id: string; number: number; status: ArenaEditionStatus; champion: string | null; finishedAt: string | null }[];
  pendingCleanup: { id: string; number: number }[];
}

export interface ArenaFormatPreset {
  id: string;
  label: string;
  format: FormatConfig;
}

export interface ArenaAdminCatalog {
  disciplines: (ArenaAdminDiscipline & { enabled: boolean })[];
  presets: ArenaFormatPreset[];
}

export type ArenaLifecycleStep = 'draw' | 'round' | 'awards' | 'cancelled' | 'recurrence' | 'idle';

export type ArenaSettingsPatch = Partial<Pick<ArenaAdminSettings, 'announceChannelId' | 'channel' | 'recurrence'>>;
