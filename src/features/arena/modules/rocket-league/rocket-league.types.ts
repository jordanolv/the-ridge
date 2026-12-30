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

export interface KickoffProfile {
  stats: KickoffStats;
  car: KickoffCar;
}

export type KickoffSide = 'a' | 'b';

export type KickoffGameStats = {
  goals: number;
  shots: number;
  saves: number;
  demos: number;
  kickoffsWon: number;
  score: number;
};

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
  bv?: BallPosition;
  kin?: Record<KickoffSide, KickoffCarKinematics>;
}

export type KickoffCarKinematics = [vx: number, vy: number, z?: number, vz?: number];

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
  engine?: number;
  events: KickoffEvent[];
  stats: Record<KickoffSide, KickoffGameStats>;
}

export type KickoffGameSeconds = 150 | 300;
export const KICKOFF_GAME_SECONDS: readonly KickoffGameSeconds[] = [150, 300];

export interface KickoffSettings {
  gameSeconds: KickoffGameSeconds;
}
