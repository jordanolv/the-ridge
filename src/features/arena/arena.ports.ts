import type { ArenaAdminSettings, ArenaEditionStatus, ArenaGame, ArenaGameStatsLine, ArenaProfileRecord, ArenaRewards, Side } from './arena.types';
import type { ArenaEntrant } from './discipline';
import type { ArenaMatch, FormatConfig } from './formats/format.types';

export interface ArenaRoundRecord {
  index: number;
  resolvesAt: Date;
  resolved: boolean;
}

export interface ArenaEditionRecord<Settings = unknown, Profile = unknown> {
  id: string;
  discipline: string;
  number: number;
  status: ArenaEditionStatus;
  startsAt: Date;
  size: number;
  fillBots: boolean;
  matchHours: number[];
  format: FormatConfig;
  settings: Settings;
  rewards: ArenaRewards;
  registrations: ArenaEntrant<Profile>[];
  entrants: ArenaEntrant<Profile>[];
  matches: ArenaMatch[];
  rounds: ArenaRoundRecord[];
  awardsAt: Date | null;
  rewardsPaidAt: Date | null;
  finishedAt: Date | null;
  createdAt: Date;
  engineVersion: number;
  revision: number;
}

export type NewArenaEdition<Settings = unknown, Profile = unknown> = Omit<ArenaEditionRecord<Settings, Profile>, 'id' | 'number' | 'revision'>;

export interface ArenaGameStatsRow {
  matchId: string;
  index: number;
  stats: Record<Side, ArenaGameStatsLine>;
}

export interface PlayedGame<Replay extends ArenaGame = ArenaGame> {
  matchId: string;
  replay: Replay;
}

export interface ArenaEditionStore<Settings = unknown, Profile = unknown> {
  active(): Promise<ArenaEditionRecord<Settings, Profile> | null>;
  byId(id: string): Promise<ArenaEditionRecord<Settings, Profile> | null>;
  finished(limit: number): Promise<ArenaEditionRecord<Settings, Profile>[]>;
  /** Terminées ou annulées, sans les éditions supprimées. */
  closed(limit: number): Promise<ArenaEditionRecord<Settings, Profile>[]>;
  latest(): Promise<ArenaEditionRecord<Settings, Profile> | null>;
  /** Éditions supprimées comprises : la récurrence se cale toujours sur le dernier lancement. */
  lastLaunchedAt(): Promise<Date | null>;
  /** Seule une édition terminée ou annulée se supprime ; ses données restent en base. */
  markDeleted(id: string, at: Date): Promise<ArenaEditionDeletion>;
  deletedAmong(ids: readonly string[]): Promise<ArenaDeletedEdition[]>;
  create(edition: NewArenaEdition<Settings, Profile>): Promise<ArenaEditionRecord<Settings, Profile>>;
  save(edition: ArenaEditionRecord<Settings, Profile>): Promise<boolean>;
  addRegistration(editionId: string, entrant: ArenaEntrant<Profile>, capacity: number): Promise<boolean>;
  updateRegistration(editionId: string, entrant: ArenaEntrant<Profile>): Promise<boolean>;
  removeRegistration(editionId: string, userId: string): Promise<boolean>;
  saveGames(editionId: string, games: readonly PlayedGame[]): Promise<void>;
  games(editionId: string, matchId: string): Promise<ArenaGame[]>;
  gameStats(editionId: string): Promise<ArenaGameStatsRow[]>;
}

export type ArenaEditionDeletion = 'deleted' | 'already-deleted' | 'refused';

export interface ArenaDeletedEdition {
  id: string;
  number: number;
  deletedAt: Date;
}

export interface ArenaLaunchLedger {
  rewardedLaunchesAfter(since: Date): Promise<{ createdAt: Date; rewards: ArenaRewards }[]>;
}

export interface ArenaProfileStore<Profile = unknown> {
  get(userId: string): Promise<ArenaProfileRecord<Profile> | null>;
  save(userId: string, record: ArenaProfileRecord<Profile>): Promise<void>;
}

export interface ArenaViewerState {
  antiSpoiler: boolean;
  revealed: ReadonlySet<string>;
}

export interface ArenaViewerStore {
  get(userId: string): Promise<ArenaViewerState>;
  setAntiSpoiler(userId: string, enabled: boolean): Promise<void>;
  reveal(userId: string, keys: readonly string[]): Promise<void>;
  conceal(userId: string, keys: readonly string[] | 'all'): Promise<void>;
}

export interface ArenaSettingsStore<Settings = unknown> {
  get(): Promise<ArenaAdminSettings<Settings>>;
  save(settings: ArenaAdminSettings<Settings>): Promise<void>;
}

export type ArenaPlacement = 'champion' | 'finalist' | 'semifinalist';

export interface ArenaAward {
  discipline: string;
  disciplineName: string;
  editionId: string;
  editionNumber: number;
  userId: string;
  name: string;
  placement: ArenaPlacement;
  money: number;
  receipt: string;
}

export interface ArenaPrizeGranter {
  grant(award: ArenaAward): Promise<void>;
}

export type ArenaAnnouncement = 'open' | 'draw' | 'round' | 'awards' | 'cancelled';

export interface ArenaAnnouncer {
  announce(kind: ArenaAnnouncement, edition: ArenaEditionRecord, settings: ArenaAdminSettings): Promise<void>;
}

export type ArenaChannelMode = 'creating' | 'dedicated' | 'fallback';
export type ArenaChannelLayout = 'channel' | 'category';
export type ArenaChannelAccess = 'readonly' | 'discussion';

export interface ArenaTrackerRecord {
  channelId: string;
  messageId: string;
  signature: string;
}

export interface ArenaReplayPost {
  matchId: string;
  channelId: string;
  messageId: string;
  postedAt: Date;
  revealAt: Date;
  revealedAt: Date | null;
}

export interface ArenaChannelPurge {
  requestedAt: Date;
  /** Salons et catégories partagés au moment de la demande, jamais supprimés. */
  keep: string[];
}

export interface ArenaChannelRecord {
  editionId: string;
  mode: ArenaChannelMode;
  layout: ArenaChannelLayout;
  channelId: string | null;
  categoryId: string | null;
  discussionId: string | null;
  replays: ArenaReplayPost[];
  tracker: ArenaTrackerRecord | null;
  posted: string[];
  fallbackReason: string | null;
  archiveAttempts: number;
  lostAt: Date | null;
  archivedAt: Date | null;
  deletedAt: Date | null;
  purge: ArenaChannelPurge | null;
  createdAt: Date;
}

export type ArenaChannelPatch = Partial<Pick<ArenaChannelRecord, 'mode' | 'channelId' | 'categoryId' | 'discussionId' | 'tracker' | 'fallbackReason' | 'archiveAttempts' | 'lostAt' | 'archivedAt' | 'deletedAt' | 'purge'>>;

export interface ArenaChannelStore {
  byEdition(editionId: string): Promise<ArenaChannelRecord | null>;
  /** Faux si l'édition a déjà son enregistrement. */
  create(record: ArenaChannelRecord): Promise<boolean>;
  /** Vrai pour le seul appel qui réserve la clé : une annonce n'est jamais publiée deux fois. */
  claim(editionId: string, key: string): Promise<boolean>;
  release(editionId: string, key: string): Promise<void>;
  update(editionId: string, patch: ArenaChannelPatch): Promise<void>;
  /** Tous les matchs d'un même message, en une écriture : faux, et rien d'écrit, si l'un d'eux est déjà enregistré. */
  addReplays(editionId: string, posts: readonly ArenaReplayPost[]): Promise<boolean>;
  markRevealed(editionId: string, matchId: string, at: Date): Promise<void>;
  maintained(): Promise<ArenaChannelRecord[]>;
  /** Éditions dont la suppression des salons est demandée et pas encore faite. */
  purging(): Promise<string[]>;
}

export class ArenaChannelGoneError extends Error {}
export class ArenaChannelPermissionError extends Error {}

export const DISCORD_CATEGORY_LIMIT = 50;

export interface ArenaChannelGateway<Message> {
  resolveCategory(preferredId: string | null): Promise<string | null>;
  channelsIn(categoryId: string): Promise<string[]>;
  findChannel(name: string, categoryId?: string | null): Promise<string | null>;
  findCategory(name: string): Promise<string | null>;
  /** Lève `ArenaChannelPermissionError` si le bot ne peut pas créer le salon. */
  createChannel(name: string, categoryId: string | null, access?: ArenaChannelAccess): Promise<string>;
  /** Placée juste sous `anchorId` quand il existe ; lève `ArenaChannelPermissionError` sans *Gérer les salons*. */
  createCategory(name: string, anchorId: string | null): Promise<string>;
  findMessageWithButton(channelId: string, customId: string): Promise<{ messageId: string; postedAt: Date } | null>;
  /** Lève `ArenaChannelGoneError` si le salon n'existe plus. */
  post(channelId: string, message: Message): Promise<string>;
  /** Faux si le message n'existe plus ; lève `ArenaChannelGoneError` si le salon n'existe plus. */
  edit(channelId: string, messageId: string, message: Message): Promise<boolean>;
  lock(channelId: string): Promise<void>;
  move(channelId: string, categoryId: string): Promise<void>;
  /** Salon ou catégorie ; un salon déjà supprimé compte comme supprimé. */
  delete(channelId: string): Promise<void>;
}

export const revealKey = (editionId: string, matchId: string) => `${editionId}:${matchId}`;
