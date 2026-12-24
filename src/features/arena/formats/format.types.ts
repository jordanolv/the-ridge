export type Side = 'a' | 'b';

export const PHASE_KINDS = ['groups', 'swiss', 'league', 'single-elimination', 'double-elimination'] as const;
export type PhaseKind = (typeof PHASE_KINDS)[number];

export const TIEBREAKS = ['game-diff', 'games-won', 'head-to-head', 'buchholz'] as const;
export type Tiebreak = (typeof TIEBREAKS)[number];

export const BEST_OFS = [1, 3, 5, 7] as const;
export type BestOf = (typeof BEST_OFS)[number];

export interface GroupsPhase {
  kind: 'groups';
  groups: number;
  qualifiersPerGroup: number;
  legs: 1 | 2;
  bestOf: BestOf;
}

export interface SwissPhase {
  kind: 'swiss';
  wins: number;
  qualifiers: number;
  bestOf: BestOf;
}

export interface LeaguePhase {
  kind: 'league';
  legs: 1 | 2;
  qualifiers: number;
  bestOf: BestOf;
}

export interface SingleEliminationPhase {
  kind: 'single-elimination';
  bestOf: BestOf;
  finalBestOf: BestOf;
}

export interface DoubleEliminationPhase {
  kind: 'double-elimination';
  bestOf: BestOf;
  grandFinalReset: boolean;
}

export type PhaseConfig = GroupsPhase | SwissPhase | LeaguePhase | SingleEliminationPhase | DoubleEliminationPhase;
export type RankingPhase = GroupsPhase | SwissPhase | LeaguePhase;
export type EliminationPhase = SingleEliminationPhase | DoubleEliminationPhase;

export interface FormatConfig {
  phases: PhaseConfig[];
  tiebreaks: Tiebreak[];
}

export type Stage = 'swiss' | 'group' | 'league' | 'upper' | 'lower' | 'final';

export interface SlotSource {
  match: string;
  take: 'winner' | 'loser' | 'played';
}

export type SlotSources = [SlotSource | null, SlotSource | null];

export interface GameSummary {
  index: number;
  score: [number, number];
  overtime: boolean;
}

export interface ArenaMatch {
  id: string;
  phase: number;
  stage: Stage;
  round: number;
  slot: number;
  step: number;
  bestOf: number;
  pool?: string;
  group?: number;
  seeds?: [number | null, number | null];
  a: string | null;
  b: string | null;
  from: SlotSources;
  wins: [number, number] | null;
  winner: Side | null;
  games: GameSummary[];
  skipped?: boolean;
  bye?: boolean;
}

export interface Seeded {
  id: string;
  lastMatch: string | null;
}

export type StandingStatus = 'active' | 'qualified' | 'eliminated';

export interface Standing {
  id: string;
  seed: number;
  played: number;
  wins: number;
  losses: number;
  gamesWon: number;
  gamesLost: number;
  byes: number;
  opponents: Set<string>;
  lastMatch: string | null;
}

export interface Placements {
  champion: string | null;
  finalist: string | null;
  semifinalists: string[];
}
