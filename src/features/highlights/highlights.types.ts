import type { RefugeActionKey, RefugeHighlightSettings } from '../../shared/refuge/refuge-highlights.gateway';

export type HighlightSettings = RefugeHighlightSettings;

export type HighlightKind = 'rl-rank-up' | 'leaderboard-leader' | 'daily-streak';

export interface HighlightButton {
  action: RefugeActionKey;
  label: string;
  emoji: string;
}

export interface HighlightAnnouncement {
  kind: HighlightKind;
  channelId: string;
  accentColor: number;
  lines: string[];
  buttons: HighlightButton[];
}

export interface HighlightPublisher {
  publish(announcement: HighlightAnnouncement): Promise<void>;
}

export interface RlRankKey {
  guildId: string;
  userId: string;
  playlist: string;
}

export interface RlRankHighlightStore {
  /** Vrai si aucun état n'existait : la valeur devient la référence, sans annonce. */
  initialize(key: RlRankKey, tier: number): Promise<boolean>;
  raise(key: RlRankKey, tier: number): Promise<void>;
  /** Vrai si ce rang dépasse le record et que la dernière annonce date d'avant `announcedBefore` : l'annonce revient à l'appelant. */
  claimRankUp(key: RlRankKey, tier: number, now: Date, announcedBefore: Date): Promise<boolean>;
}

export interface LeaderHighlightState {
  userId: string;
  announcedAt: Date | null;
}

export interface LeaderHighlightStore {
  find(guildId: string): Promise<LeaderHighlightState | null>;
  initialize(guildId: string, userId: string): Promise<boolean>;
  replace(guildId: string, previousUserId: string, userId: string): Promise<boolean>;
  claim(guildId: string, previousUserId: string, userId: string, now: Date, announcedBefore: Date): Promise<boolean>;
}

export interface DailyStreakKey {
  guildId: string;
  userId: string;
  milestone: number;
  seriesStartDay: string;
}

export interface DailyStreakHighlightStore {
  claim(key: DailyStreakKey, now: Date): Promise<boolean>;
}

export interface HighlightStateStore {
  rlRanks: RlRankHighlightStore;
  leader: LeaderHighlightStore;
  dailyStreaks: DailyStreakHighlightStore;
}

export interface LeaderSnapshot {
  userId: string;
  level: number;
  exp: number;
}

export type LeaderCheck = 'none' | 'bootstrap' | 'unchanged' | 'silenced' | 'cooldown' | 'published' | 'failed';
