import type { ObservedRlMember, ObservedRlRank } from '../../../shared/highlights/server-highlights.types';
import type { RefugeActionKey } from '../../../shared/refuge/refuge-highlights.gateway';
import type {
  DailyStreakKey,
  HighlightAnnouncement,
  HighlightPublisher,
  HighlightSettings,
  HighlightStateStore,
  LeaderHighlightState,
  LeaderSnapshot,
  RlRankKey,
} from '../highlights.types';
import { ServerHighlightsService } from '../services/server-highlights.service';

export const GUILD = 'g1';
export const ACTIVITY_CHANNEL = '444444444444444444';
export const RL_CHANNEL = '555555555555555555';
export const PANEL_CHANNEL = '666666666666666666';

const ALL_ACTIONS: RefugeActionKey[] = ['profile', 'balance', 'daily', 'leaderboard', 'rl-rank', 'rl-leaderboard', 'rl-tournaments'];

export function highlightSettings(overrides: Partial<Omit<HighlightSettings, 'highlights'>> & { highlights?: Partial<HighlightSettings['highlights']> } = {}): HighlightSettings {
  const { highlights, ...rest } = overrides;
  return {
    contextualButtonsEnabled: true,
    enabledActions: new Set(ALL_ACTIONS),
    panelChannelId: PANEL_CHANNEL,
    activityChannelId: ACTIVITY_CHANNEL,
    rocketLeagueChannelId: RL_CHANNEL,
    ...rest,
    highlights: {
      enabled: true,
      rlRankUpEnabled: true,
      leaderboardLeaderEnabled: true,
      dailyStreakEnabled: true,
      dailyStreakMilestones: [7, 14, 30, 60, 100],
      highlightCooldownSeconds: 3600,
      ...highlights,
    },
  };
}

const rlKey = (key: RlRankKey) => `${key.guildId}:${key.userId}:${key.playlist}`;
const dailyKey = (key: DailyStreakKey) => `${key.guildId}:${key.userId}:${key.milestone}:${key.seriesStartDay}`;
const notAnnouncedSince = (announcedAt: Date | null, before: Date) => !announcedAt || announcedAt.getTime() <= before.getTime();

export class MemoryHighlightStore implements HighlightStateStore {
  readonly rlRankDocs = new Map<string, { bestTier: number; announcedAt: Date | null }>();
  readonly leaderDocs = new Map<string, LeaderHighlightState>();
  readonly dailyDocs = new Set<string>();

  rlRanks = {
    initialize: async (key: RlRankKey, tier: number) => {
      if (this.rlRankDocs.has(rlKey(key))) return false;
      this.rlRankDocs.set(rlKey(key), { bestTier: tier, announcedAt: null });
      return true;
    },
    raise: async (key: RlRankKey, tier: number) => {
      const doc = this.rlRankDocs.get(rlKey(key));
      if (doc) doc.bestTier = Math.max(doc.bestTier, tier);
    },
    claimRankUp: async (key: RlRankKey, tier: number, now: Date, before: Date) => {
      const doc = this.rlRankDocs.get(rlKey(key));
      if (!doc || doc.bestTier >= tier || !notAnnouncedSince(doc.announcedAt, before)) return false;
      doc.bestTier = tier;
      doc.announcedAt = now;
      return true;
    },
  };

  leader = {
    find: async (guildId: string) => {
      const doc = this.leaderDocs.get(guildId);
      return doc ? { ...doc } : null;
    },
    initialize: async (guildId: string, userId: string) => {
      if (this.leaderDocs.has(guildId)) return false;
      this.leaderDocs.set(guildId, { userId, announcedAt: null });
      return true;
    },
    replace: async (guildId: string, previousUserId: string, userId: string) => {
      const doc = this.leaderDocs.get(guildId);
      if (doc?.userId !== previousUserId) return false;
      doc.userId = userId;
      return true;
    },
    claim: async (guildId: string, previousUserId: string, userId: string, now: Date, before: Date) => {
      const doc = this.leaderDocs.get(guildId);
      if (doc?.userId !== previousUserId || !notAnnouncedSince(doc.announcedAt, before)) return false;
      doc.userId = userId;
      doc.announcedAt = now;
      return true;
    },
  };

  dailyStreaks = {
    claim: async (key: DailyStreakKey) => {
      if (this.dailyDocs.has(dailyKey(key))) return false;
      this.dailyDocs.add(dailyKey(key));
      return true;
    },
  };
}

export class FakeHighlightPublisher implements HighlightPublisher {
  readonly published: HighlightAnnouncement[] = [];
  failWith: Error | null = null;

  async publish(announcement: HighlightAnnouncement) {
    if (this.failWith) throw this.failWith;
    this.published.push(announcement);
  }
}

export function highlightsHarness(initialSettings = highlightSettings()) {
  const clock = { now: new Date('2026-12-19T12:00:00Z') };
  const state = { settings: initialSettings, leader: null as LeaderSnapshot | null, settingsError: null as Error | null };
  const store = new MemoryHighlightStore();
  const publisher = new FakeHighlightPublisher();
  const logs: { level: string; title: string; message: string }[] = [];
  const service = new ServerHighlightsService({
    settings: async () => {
      if (state.settingsError) throw state.settingsError;
      return state.settings;
    },
    store,
    publisher,
    leader: async () => state.leader,
    log: (level, title, message) => { logs.push({ level, title, message }); },
    now: () => clock.now,
  });
  const advance = (seconds: number) => { clock.now = new Date(clock.now.getTime() + seconds * 1000); };
  return { service, store, publisher, logs, state, clock, advance };
}

const TIER_LABELS: Record<number, string> = { 15: 'Diamant III', 16: 'Champion I', 17: 'Champion II', 18: 'Champion III' };

export function rlRank(tier: number, playlist = 'doubles'): ObservedRlRank {
  return { playlist, playlistLabel: playlist === 'doubles' ? 'Doubles' : playlist, tier, label: TIER_LABELS[tier] ?? `Tier ${tier}`, color: '#a463f5' };
}

export const rlMember = (discordId: string, ...ranks: ObservedRlRank[]): ObservedRlMember => ({ discordId, ranks });
