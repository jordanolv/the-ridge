export const KICKOFF_STATS = ['shooting', 'aerial', 'demo', 'defense', 'speed'] as const;
export type KickoffStat = (typeof KICKOFF_STATS)[number];
export type KickoffStats = Record<KickoffStat, number>;

export const KICKOFF_CAR_BODIES = ['octane', 'fennec', 'dominus', 'plank', 'breakout', 'hybrid', 'merc'] as const;
export type KickoffCarBody = (typeof KICKOFF_CAR_BODIES)[number];

export const KICKOFF_HITBOXES = ['octane', 'dominus', 'plank', 'breakout', 'hybrid', 'merc'] as const;
export type KickoffHitbox = (typeof KICKOFF_HITBOXES)[number];

export const KICKOFF_DECALS = ['none', 'stripes', 'flames', 'checker', 'number', 'wave'] as const;
export type KickoffDecal = (typeof KICKOFF_DECALS)[number];

export interface KickoffCar {
  body: KickoffCarBody;
  primary: string;
  accent: string;
  decal: KickoffDecal;
}

export interface KickoffPlayerProfile {
  name: string;
  stats: KickoffStats;
  car: KickoffCar;
  updatedAt: string;
}

export interface KickoffProfileInput {
  stats: KickoffStats;
  car: KickoffCar;
}

export type KickoffSide = 'a' | 'b';

export interface KickoffGameStats {
  goals: number;
  shots: number;
  saves: number;
  demos: number;
  kickoffsWon: number;
  score: number;
}

export type Vec2 = [number, number];
export type BallPosition = [number, number, number];

export const KICKOFF_CAR_ACTIONS = ['boost', 'jump', 'flip', 'aerial', 'demo'] as const;
export type KickoffCarAction = (typeof KICKOFF_CAR_ACTIONS)[number];

export interface KickoffKeyframe {
  t: number;
  ball: BallPosition;
  a: Vec2;
  b: Vec2;
  cut?: boolean;
  respawn?: KickoffSide;
  touch?: KickoffSide;
  act?: Partial<Record<KickoffSide, KickoffCarAction>>;
}

export const KICKOFF_EVENT_KINDS = ['kickoff', 'aerial', 'shot', 'save', 'miss', 'goal', 'demo', 'clear', 'overtime', 'end'] as const;
export type KickoffEventKind = (typeof KICKOFF_EVENT_KINDS)[number];

export const KICKOFF_GOAL_STYLES = ['frappe', 'aerienne', 'demo', 'contre', 'rush'] as const;
export type KickoffGoalStyle = (typeof KICKOFF_GOAL_STYLES)[number];

export interface KickoffEvent {
  t: number;
  kind: KickoffEventKind;
  side?: KickoffSide;
  text: string;
  score?: [number, number];
  style?: KickoffGoalStyle;
}

export interface KickoffGameReplay {
  index: number;
  seed: number;
  duration: number;
  regulation: number;
  overtime: boolean;
  score: [number, number];
  keyframes: KickoffKeyframe[];
  events: KickoffEvent[];
  stats: Record<KickoffSide, KickoffGameStats>;
}

export interface KickoffGameSummary {
  index: number;
  score: [number, number];
  overtime: boolean;
}

export type KickoffEditionStatus = 'registration' | 'running' | 'awards' | 'finished' | 'cancelled';
export type KickoffBracketSize = 8 | 16 | 32;
export const KICKOFF_BRACKET_SIZES: readonly KickoffBracketSize[] = [8, 16, 32];

export interface KickoffRewards {
  champion: number;
  finalist: number;
  semifinalist: number;
}

export interface KickoffEntrantView {
  id: string;
  name: string;
  isBot: boolean;
  isMe: boolean;
  stats: KickoffStats;
  car: KickoffCar;
}

export type KickoffSlotView =
  | { kind: 'entrant'; entrant: KickoffEntrantView }
  | { kind: 'pending'; from: string }
  | { kind: 'hidden'; from: string };

export type KickoffMatchState = 'scheduled' | 'unseen' | 'revealed';

export interface KickoffMatchView {
  id: string;
  round: number;
  slot: number;
  bestOf: number;
  a: KickoffSlotView;
  b: KickoffSlotView;
  state: KickoffMatchState;
  watchable: boolean;
  mine: boolean;
  wins?: [number, number];
  winner?: KickoffSide;
  games?: KickoffGameSummary[];
}

export interface KickoffRoundView {
  index: number;
  name: string;
  bestOf: number;
  resolvesAt: string;
  resolved: boolean;
  matches: KickoffMatchView[];
}

export interface KickoffPodiumView {
  champion: KickoffEntrantView | null;
  finalist: KickoffEntrantView | null;
  semifinalists: KickoffEntrantView[];
}

export interface KickoffLeaderRow {
  entrant: KickoffEntrantView;
  value: number;
}

export interface KickoffLeaderboards {
  scope: 'revealed' | 'all';
  podium: KickoffPodiumView;
  scorers: KickoffLeaderRow[];
  demos: KickoffLeaderRow[];
  saves: KickoffLeaderRow[];
}

export interface KickoffEditionView {
  id: string;
  number: number;
  status: KickoffEditionStatus;
  startsAt: string;
  roundHour: number;
  bracketSize: KickoffBracketSize;
  rewards: KickoffRewards;
  entrants: KickoffEntrantView[];
  rounds: KickoffRoundView[];
  nextEventAt: string | null;
  awardsAt: string | null;
}

export interface KickoffHallEntry {
  editionId: string;
  number: number;
  finishedAt: string;
  champion: KickoffEntrantView | null;
  finalist: KickoffEntrantView | null;
  hidden: boolean;
}

export interface KickoffSummary {
  now: string;
  edition: KickoffEditionView | null;
  board: KickoffEditionView | null;
  me: {
    profile: KickoffPlayerProfile | null;
    defaultName: string;
    registered: boolean;
    antiSpoiler: boolean;
  };
  leaderboards: KickoffLeaderboards | null;
  hallOfFame: KickoffHallEntry[];
}

export interface KickoffMatchDetail {
  match: KickoffMatchView;
  a: KickoffEntrantView;
  b: KickoffEntrantView;
  games: KickoffGameReplay[];
}

export interface KickoffSpotlight {
  editionId: string;
  number: number;
  status: Extract<KickoffEditionStatus, 'registration' | 'running' | 'awards'>;
  startsAt: string;
  nextEventAt: string | null;
  entrants: number;
  bracketSize: KickoffBracketSize;
  registered: boolean;
  unseenMatches: number;
}

export type KickoffFailureReason =
  | 'no-edition'
  | 'closed'
  | 'full'
  | 'no-profile'
  | 'invalid-profile'
  | 'unknown-match'
  | 'not-played'
  | 'hidden';

export type KickoffActionResult<T> = { ok: true; data: T } | { ok: false; reason: KickoffFailureReason; message: string };

export interface KickoffRecurrence {
  enabled: boolean;
  registrationDays: number;
}

export interface KickoffAdminSettings {
  announceChannelId: string | null;
  recurrence: KickoffRecurrence;
  defaults: KickoffLaunchInput;
}

export interface KickoffLaunchInput {
  startsAt: string;
  bracketSize: KickoffBracketSize;
  roundHour: number;
  rewards: KickoffRewards;
}

export interface KickoffAdminEdition {
  id: string;
  number: number;
  status: KickoffEditionStatus;
  startsAt: string;
  roundHour: number;
  bracketSize: KickoffBracketSize;
  rewards: KickoffRewards;
  humans: { id: string; name: string }[];
  rounds: { index: number; name: string; resolvesAt: string; resolved: boolean }[];
  nextEventAt: string | null;
  rewardsPaid: boolean;
}

export interface KickoffAdminView {
  settings: KickoffAdminSettings;
  current: KickoffAdminEdition | null;
  nextRecurrenceAt: string | null;
  history: { id: string; number: number; status: KickoffEditionStatus; champion: string | null; finishedAt: string | null }[];
}
