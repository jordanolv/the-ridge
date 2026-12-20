import type { DailyStreakHighlight, DailyStreakReached, ObservedRlMember, ObservedRlRank } from '../../../shared/highlights/server-highlights.types';
import type {
  HighlightAnnouncement,
  HighlightPublisher,
  HighlightSettings,
  HighlightStateStore,
  LeaderCheck,
  LeaderSnapshot,
  RlRankKey,
} from '../highlights.types';
import { dailyStreakAnnouncement, leaderAnnouncement, rlRankUpAnnouncement } from './highlight.views';
import { isRocketLeagueEnabled } from '../../../shared/config/features';

export type HighlightLogger = (level: 'warning' | 'error', title: string, message: string) => Promise<void> | void;

export interface ServerHighlightsDeps {
  settings: (guildId: string) => Promise<HighlightSettings>;
  store: HighlightStateStore;
  publisher: HighlightPublisher;
  leader: () => Promise<LeaderSnapshot | null>;
  log: HighlightLogger;
  now: () => Date;
}

/** Un même rang revu dans cet intervalle n'est pas relu en base : les vues RL relisent les ranks en cache à chaque affichage. */
export const RL_OBSERVATION_THROTTLE_MS = 60_000;

type Toggle = 'rlRankUpEnabled' | 'leaderboardLeaderEnabled' | 'dailyStreakEnabled';

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

export class ServerHighlightsService {
  private readonly recentRlObservations = new Map<string, { tier: number; at: number }>();

  constructor(private readonly deps: ServerHighlightsDeps) {}

  async rlRanksObserved(guildId: string, members: ObservedRlMember[]): Promise<number> {
    if (!isRocketLeagueEnabled()) return 0;
    try {
      const fresh = members.flatMap(member =>
        member.ranks.filter(rank => this.isFreshRlObservation(guildId, member.discordId, rank)).map(rank => ({ userId: member.discordId, rank })),
      );
      if (!fresh.length) return 0;
      const settings = await this.deps.settings(guildId);
      let published = 0;
      for (const { userId, rank } of fresh) {
        if (await this.rlRankObserved(settings, { guildId, userId, playlist: rank.playlist }, rank)) published++;
      }
      return published;
    } catch (error) {
      await this.fail('Montée de rank RL', `Relevé des ranks non traité : ${errorMessage(error)}`);
      return 0;
    }
  }

  async checkLeader(guildId: string): Promise<LeaderCheck> {
    try {
      const leader = await this.deps.leader();
      if (!leader) return 'none';
      const { store } = this.deps;
      const known = await store.leader.find(guildId);
      if (!known) {
        await store.leader.initialize(guildId, leader.userId);
        return 'bootstrap';
      }
      if (known.userId === leader.userId) return 'unchanged';

      const settings = await this.deps.settings(guildId);
      const channelId = this.target(settings, 'leaderboardLeaderEnabled', settings.activityChannelId);
      if (!channelId) {
        await store.leader.replace(guildId, known.userId, leader.userId);
        return 'silenced';
      }
      const now = this.deps.now();
      const announcedBefore = this.cooldownStart(settings, now);
      if (known.announcedAt && known.announcedAt.getTime() > announcedBefore.getTime()) return 'cooldown';
      if (!(await store.leader.claim(guildId, known.userId, leader.userId, now, announcedBefore))) return 'unchanged';
      const announcement = leaderAnnouncement(settings, channelId, leader, known.userId);
      return (await this.publish(announcement, `Nouveau n°1 <@${leader.userId}>`)) ? 'published' : 'failed';
    } catch (error) {
      await this.fail('Nouveau n°1', `Vérification du classement général impossible : ${errorMessage(error)}`);
      return 'failed';
    }
  }

  async dailyStreakReached(guildId: string, event: DailyStreakReached): Promise<DailyStreakHighlight | null> {
    try {
      const settings = await this.deps.settings(guildId);
      if (!settings.highlights.dailyStreakMilestones.includes(event.streak)) return null;
      const milestone = event.streak;
      if (!this.active(settings, 'dailyStreakEnabled')) return { milestone, status: 'disabled' };
      const channelId = this.target(settings, 'dailyStreakEnabled', settings.activityChannelId);
      if (!channelId) return { milestone, status: 'no-channel' };
      const key = { guildId, userId: event.userId, milestone, seriesStartDay: event.seriesStartDay };
      if (!(await this.deps.store.dailyStreaks.claim(key, this.deps.now()))) return { milestone, status: 'duplicate' };
      const announcement = dailyStreakAnnouncement(settings, channelId, event.userId, milestone);
      const published = await this.publish(announcement, `Palier de série ${milestone} de <@${event.userId}>`);
      return { milestone, status: published ? 'published' : 'failed' };
    } catch (error) {
      await this.fail('Palier de série', `Palier de série de <@${event.userId}> non traité : ${errorMessage(error)}`);
      return null;
    }
  }

  private async rlRankObserved(settings: HighlightSettings, key: RlRankKey, rank: ObservedRlRank): Promise<boolean> {
    const { rlRanks } = this.deps.store;
    if (await rlRanks.initialize(key, rank.tier)) return false;
    const channelId = this.target(settings, 'rlRankUpEnabled', settings.rocketLeagueChannelId);
    if (!channelId) {
      await rlRanks.raise(key, rank.tier);
      return false;
    }
    const now = this.deps.now();
    if (!(await rlRanks.claimRankUp(key, rank.tier, now, this.cooldownStart(settings, now)))) return false;
    const announcement = rlRankUpAnnouncement(settings, channelId, key.userId, rank);
    return this.publish(announcement, `Montée de rank de <@${key.userId}> (${rank.label}, ${rank.playlistLabel})`);
  }

  private isFreshRlObservation(guildId: string, userId: string, rank: ObservedRlRank): boolean {
    const cacheKey = `${guildId}:${userId}:${rank.playlist}`;
    const now = this.deps.now().getTime();
    const previous = this.recentRlObservations.get(cacheKey);
    if (previous && previous.tier === rank.tier && now - previous.at < RL_OBSERVATION_THROTTLE_MS) return false;
    this.recentRlObservations.set(cacheKey, { tier: rank.tier, at: now });
    return true;
  }

  private active(settings: HighlightSettings, toggle: Toggle): boolean {
    return settings.highlights.enabled && settings.highlights[toggle];
  }

  private target(settings: HighlightSettings, toggle: Toggle, channelId: string | null): string | null {
    if (!this.active(settings, toggle) || !channelId) return null;
    return channelId === settings.panelChannelId ? null : channelId;
  }

  private cooldownStart(settings: HighlightSettings, now: Date): Date {
    return new Date(now.getTime() - settings.highlights.highlightCooldownSeconds * 1000);
  }

  private async publish(announcement: HighlightAnnouncement, subject: string): Promise<boolean> {
    try {
      await this.deps.publisher.publish(announcement);
      return true;
    } catch (error) {
      await this.fail('Annonce non publiée', `${subject} dans <#${announcement.channelId}> : ${errorMessage(error)}`, 'warning');
      return false;
    }
  }

  private async fail(title: string, message: string, level: 'warning' | 'error' = 'error'): Promise<void> {
    await Promise.resolve()
      .then(() => this.deps.log(level, title, message))
      .catch(() => {});
  }
}
