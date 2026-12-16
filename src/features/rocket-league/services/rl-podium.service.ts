import { parisWeekKey } from '../../../shared/time/week-key';
import { DAY_S, PODIUM_MAX_POST_ATTEMPTS, RL_RANKS_TIME } from '../rocket-league.constants';
import { RlLogger } from '../rocket-league.types';
import {
  PlayerSnapshot,
  RlLinkStore,
  RlPodiumStore,
  RlRankConfigStore,
  RlRankDiscord,
  RlRankImages,
  RlRewardStore,
  StoredPodium,
  WeeklyPodium,
} from '../rl-ranks.types';
import { describePrimeError } from './prime.client';
import { PODIUM_CATEGORIES, allocateRewards, baselineUsable, podiumPayouts, rankCategories, weeklyDelta } from './podium.rules';
import { RlPlayerData } from './rl-player-data';
import { parisMinuteOfDay, parseShopTime } from './shop.rules';

export type MintReward = (discordId: string, amount: number, reason: string) => Promise<void>;

export interface RlPodiumDeps {
  token: string | null;
  players: RlPlayerData | null;
  links: RlLinkStore;
  config: RlRankConfigStore;
  podiums: RlPodiumStore;
  rewards: RlRewardStore;
  discord: RlRankDiscord;
  images: RlRankImages;
  mint: MintReward;
  log: RlLogger;
  now: () => Date;
}

export type PodiumTickOutcome = 'disabled' | 'not-due' | 'posted' | 'empty' | 'already-done' | 'post-failed' | 'gave-up' | 'failed';
export type PodiumTestOutcome = { outcome: 'posted'; participants: number } | { outcome: 'disabled' | 'no-channel' } | { outcome: 'failed'; error: string };

const MONDAY = 1;
const parisWeekday = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Paris', weekday: 'short' });
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function podiumDue(now: Date): boolean {
  return WEEKDAYS.indexOf(parisWeekday.format(now)) === MONDAY && parisMinuteOfDay(now) >= (parseShopTime(RL_RANKS_TIME) ?? 0);
}

const isEmpty = (podium: WeeklyPodium) => podium.categories.every((c) => c.entries.length === 0);

export function podiumMemberIds(podium: WeeklyPodium): string[] {
  return [...new Set(podium.categories.flatMap((c) => c.entries.map((e) => e.discordId)))];
}

export class RlPodiumService {
  constructor(private readonly deps: RlPodiumDeps) {}

  private nowS(): number {
    return Math.floor(this.deps.now().getTime() / 1000);
  }

  private describe(error: unknown): string {
    return describePrimeError(error, this.deps.token);
  }

  private async compute(week: string): Promise<{ podium: WeeklyPodium; snapshots: Map<string, PlayerSnapshot> }> {
    const players = this.deps.players;
    if (!players) throw new Error('Prime indisponible');
    const settings = await this.deps.config.getRankSettings();
    const links = await this.deps.links.findAll();
    const nowS = this.nowS();
    const snapshots = await players.snapshots(links.map((l) => l.accountId));
    const deltas = links.flatMap((link) => {
      const current = snapshots.get(link.accountId);
      return current && baselineUsable(link.baseline, nowS) ? [weeklyDelta(link, link.baseline, current)] : [];
    });
    const categories = allocateRewards(
      rankCategories(deltas, settings.podiumMinWins),
      settings.podiumRewards,
      await this.deps.rewards.rewardedIn(week),
    );
    return { podium: { week, fromS: nowS - 7 * DAY_S, toS: nowS, participants: deltas.length, categories }, snapshots };
  }

  private async saveBaselines(snapshots: Map<string, PlayerSnapshot>): Promise<void> {
    const links = await this.deps.links.findAll();
    for (const link of links) {
      const snapshot = snapshots.get(link.accountId);
      if (snapshot) await this.deps.links.saveBaseline(link.discordId, snapshot);
    }
  }

  private async pay(podium: StoredPodium): Promise<void> {
    const titles = Object.fromEntries(PODIUM_CATEGORIES.map((c) => [c.id, c.title]));
    for (const payout of podiumPayouts(podium.categories)) {
      if (!(await this.deps.rewards.claim(podium.week, payout.discordId, payout.category, payout.amount))) continue;
      try {
        await this.deps.mint(payout.discordId, payout.amount, `Podium Rocket League ${podium.week} — ${titles[payout.category]}`);
      } catch (error) {
        await this.deps.rewards.release(podium.week, payout.discordId);
        this.deps.log('error', 'Récompense RL non versée', `<@${payout.discordId}> : ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }

  private async post(channelId: string, podium: WeeklyPodium, test: boolean): Promise<void> {
    const members = await this.deps.discord.memberProfiles(podiumMemberIds(podium));
    const view = { podium, members, test };
    const image = await this.deps.images.podium(view).catch((error) => {
      this.deps.log('warning', 'Podium RL sans image', String(error));
      return null;
    });
    await this.deps.discord.postPodium(channelId, view, image);
  }

  async tick(): Promise<PodiumTickOutcome> {
    if (!this.deps.players) return 'disabled';
    const settings = await this.deps.config.getRankSettings();
    if (!settings.podiumEnabled || !settings.podiumChannelId) return 'disabled';
    const now = this.deps.now();
    if (!podiumDue(now)) return 'not-due';
    const week = parisWeekKey(now);

    let stored = await this.deps.podiums.find(week);
    if (!stored) {
      let computed;
      try {
        computed = await this.compute(week);
      } catch (error) {
        this.deps.log('error', 'Podium RL reporté', `Relevé Prime impossible, nouvel essai dans 10 minutes : ${this.describe(error)}`);
        return 'failed';
      }
      if (await this.deps.podiums.create(computed.podium)) await this.saveBaselines(computed.snapshots);
      stored = await this.deps.podiums.find(week);
      if (!stored) return 'failed';
    }
    if (stored.postedAt !== null) return 'already-done';
    if (stored.postAttempts >= PODIUM_MAX_POST_ATTEMPTS) return 'gave-up';

    await this.pay(stored);
    if (isEmpty(stored)) {
      await this.deps.podiums.markPosted(week, this.nowS());
      this.deps.log('info', 'Podium RL vide', `Semaine ${week} : aucun membre lié n'a joué, rien n'est publié.`);
      return 'empty';
    }
    try {
      await this.post(settings.podiumChannelId, stored, false);
      await this.deps.podiums.markPosted(week, this.nowS());
      this.deps.log('info', 'Podium RL publié', `Semaine ${week}, ${stored.participants} participant(s).`);
      return 'posted';
    } catch (error) {
      await this.deps.podiums.countPostAttempt(week);
      this.deps.log('error', 'Podium RL non publié', `Semaine ${week} : ${error instanceof Error ? error.message : String(error)}`);
      return 'post-failed';
    }
  }

  async postTest(): Promise<PodiumTestOutcome> {
    if (!this.deps.players) return { outcome: 'disabled' };
    const settings = await this.deps.config.getRankSettings();
    if (!settings.podiumChannelId) return { outcome: 'no-channel' };
    try {
      const { podium } = await this.compute(`test-${parisWeekKey(this.deps.now())}`);
      await this.post(settings.podiumChannelId, podium, true);
      return { outcome: 'posted', participants: podium.participants };
    } catch (error) {
      return { outcome: 'failed', error: this.describe(error) };
    }
  }
}
