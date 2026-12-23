import type { KickoffEntrant, KickoffMatch, PlayedGame } from './bracket/bracket';
import type {
  KickoffAdminSettings,
  KickoffEditionStatus,
  KickoffFormat,
  KickoffFormatConfig,
  KickoffGameReplay,
  KickoffGameStats,
  KickoffPlayerProfile,
  KickoffRewards,
  KickoffSide,
} from './kickoff.types';

export interface KickoffRoundRecord {
  index: number;
  resolvesAt: Date;
  resolved: boolean;
}

export interface KickoffEditionRecord {
  id: string;
  number: number;
  status: KickoffEditionStatus;
  startsAt: Date;
  format: KickoffFormat;
  config: KickoffFormatConfig;
  rewards: KickoffRewards;
  registrations: KickoffEntrant[];
  entrants: KickoffEntrant[];
  matches: KickoffMatch[];
  rounds: KickoffRoundRecord[];
  awardsAt: Date | null;
  rewardsPaidAt: Date | null;
  finishedAt: Date | null;
  createdAt: Date;
  engineVersion: number;
  revision: number;
}

export type NewKickoffEdition = Omit<KickoffEditionRecord, 'id' | 'number' | 'revision'>;

export interface KickoffGameStatsRow {
  matchId: string;
  index: number;
  stats: Record<KickoffSide, KickoffGameStats>;
}

export interface KickoffEditionStore {
  active(): Promise<KickoffEditionRecord | null>;
  byId(id: string): Promise<KickoffEditionRecord | null>;
  finished(limit: number): Promise<KickoffEditionRecord[]>;
  latest(): Promise<KickoffEditionRecord | null>;
  launchedAfter(since: Date): Promise<KickoffEditionRecord[]>;
  create(edition: NewKickoffEdition): Promise<KickoffEditionRecord>;
  save(edition: KickoffEditionRecord): Promise<boolean>;
  addRegistration(editionId: string, entrant: KickoffEntrant, capacity: number): Promise<boolean>;
  updateRegistration(editionId: string, entrant: KickoffEntrant): Promise<boolean>;
  removeRegistration(editionId: string, userId: string): Promise<boolean>;
  saveGames(editionId: string, games: readonly PlayedGame[]): Promise<void>;
  games(editionId: string, matchId: string): Promise<KickoffGameReplay[]>;
  gameStats(editionId: string): Promise<KickoffGameStatsRow[]>;
}

export interface KickoffPlayerStore {
  get(userId: string): Promise<KickoffPlayerProfile | null>;
  save(userId: string, profile: KickoffPlayerProfile): Promise<void>;
}

export interface KickoffViewerState {
  antiSpoiler: boolean;
  revealed: ReadonlySet<string>;
}

export interface KickoffViewerStore {
  get(userId: string): Promise<KickoffViewerState>;
  setAntiSpoiler(userId: string, enabled: boolean): Promise<void>;
  reveal(userId: string, keys: readonly string[]): Promise<void>;
}

export interface KickoffSettingsStore {
  get(): Promise<KickoffAdminSettings>;
  save(settings: KickoffAdminSettings): Promise<void>;
}

export type KickoffPlacement = 'champion' | 'finalist' | 'semifinalist';

export interface KickoffAward {
  editionId: string;
  editionNumber: number;
  userId: string;
  name: string;
  placement: KickoffPlacement;
  money: number;
  receipt: string;
}

export interface KickoffPrizeGranter {
  grant(award: KickoffAward): Promise<void>;
}

export type KickoffAnnouncement = 'open' | 'draw' | 'round' | 'awards' | 'cancelled';

export interface KickoffAnnouncer {
  announce(kind: KickoffAnnouncement, edition: KickoffEditionRecord, settings: KickoffAdminSettings): Promise<void>;
}

export const revealKey = (editionId: string, matchId: string) => `${editionId}:${matchId}`;
