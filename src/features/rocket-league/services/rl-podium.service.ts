import { parisWeekKey } from '../../../shared/time/week-key';
import {
  DAY_S, HOUR_S, PODIUM_MAX_ATTEMPTS, PODIUM_RESUME_WINDOW_S, REWARD_PENDING_STALE_S, RL_RANKS_TIME,
} from '../rocket-league.constants';
import { RlLogger } from '../rocket-league.types';
import {
  AccountSnapshot,
  FrozenPodium,
  PodiumCategory,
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

export type PodiumTickOutcome = 'disabled' | 'not-due' | 'posted' | 'empty' | 'already-done' | 'post-failed' | 'gave-up' | 'failed' | 'waiting';
export type PodiumTestOutcome = { outcome: 'posted'; participants: number } | { outcome: 'disabled' | 'no-channel' } | { outcome: 'failed'; error: string };

const MONDAY = 1;
const CATEGORY_TITLES = Object.fromEntries(PODIUM_CATEGORIES.map((c) => [c.id, c.title])) as Record<PodiumCategory, string>;
const RETRY_BASE_S = 10 * 60;
const RETRY_MAX_S = 2 * HOUR_S;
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
  private failures = 0;
  private retryAtS = 0;

  constructor(private readonly deps: RlPodiumDeps) {}

  private nowS(): number {
    return Math.floor(this.deps.now().getTime() / 1000);
  }

  private describe(error: unknown): string {
    return describePrimeError(error, this.deps.token);
  }

  private async compute(week: string): Promise<FrozenPodium> {
    const players = this.deps.players;
    if (!players) throw new Error('Prime indisponible');
    const settings = await this.deps.config.getRankSettings();
    const links = await this.deps.links.findAll();
    const nowS = this.nowS();
    const snapshots = await players.snapshots(links.map((l) => l.accountId), { strict: true });
    const deltas = links.flatMap((link) => {
      const current = snapshots.get(link.accountId);
      return current && baselineUsable(link.baseline, nowS) ? [weeklyDelta(link, link.baseline, current)] : [];
    });
    const categories = allocateRewards(
      rankCategories(deltas, settings.podiumMinWins),
      settings.podiumRewards,
      await this.deps.rewards.rewardedIn(week),
    );
    return {
      week, fromS: nowS - 7 * DAY_S, toS: nowS, participants: deltas.length, categories,
      snapshots: [...snapshots].map(([accountId, snapshot]) => ({ accountId, snapshot })),
    };
  }

  private async saveBaselines(snapshots: AccountSnapshot[]): Promise<void> {
    const byAccount = new Map(snapshots.map((s) => [s.accountId, s.snapshot]));
    for (const link of await this.deps.links.findAll()) {
      const snapshot = byAccount.get(link.accountId);
      if (snapshot) await this.deps.links.saveBaseline(link.discordId, link.accountId, snapshot);
    }
  }

  private async freeze(week: string): Promise<StoredPodium | 'failed' | 'waiting'> {
    const nowS = this.nowS();
    if (nowS < this.retryAtS) return 'waiting';
    let frozen: FrozenPodium;
    try {
      frozen = await this.compute(week);
    } catch (error) {
      const delayS = Math.min(RETRY_MAX_S, RETRY_BASE_S * 2 ** this.failures);
      this.failures++;
      this.retryAtS = nowS + delayS;
      this.deps.log('error', 'Podium RL reporté', `Relevé Prime incomplet, nouvel essai dans ${Math.round(delayS / 60)} minutes : ${this.describe(error)}`);
      return 'failed';
    }
    this.failures = 0;
    this.retryAtS = 0;
    await this.deps.podiums.create(frozen);
    return (await this.deps.podiums.find(week)) ?? 'failed';
  }

  private async payOne(week: string, payout: { discordId: string; category: PodiumCategory; amount: number }): Promise<boolean> {
    const { rewards } = this.deps;
    if (!(await rewards.claim(week, payout.discordId, payout.category, payout.amount, this.nowS()))) {
      const existing = await rewards.find(week, payout.discordId);
      if (!existing) return false;
      if (existing.paid) return true;
      if (this.nowS() - existing.claimedAt < REWARD_PENDING_STALE_S) return false;
      this.deps.log('warning', 'Récompense RL incertaine', `<@${payout.discordId}> (${week}) : versement interrompu, non relancé pour ne pas payer deux fois.`);
      return true;
    }
    try {
      await this.deps.mint(payout.discordId, payout.amount, `Podium Rocket League ${week} — ${CATEGORY_TITLES[payout.category]}`);
    } catch (error) {
      await rewards.release(week, payout.discordId);
      this.deps.log('error', 'Récompense RL non versée', `<@${payout.discordId}> : ${error instanceof Error ? error.message : String(error)} (nouvel essai au prochain passage)`);
      return false;
    }
    await rewards.confirm(week, payout.discordId).catch((error) => {
      this.deps.log('warning', 'Récompense RL versée mais non confirmée', `<@${payout.discordId}> (${week}) : ${String(error)}`);
    });
    return true;
  }

  private async pay(podium: StoredPodium): Promise<void> {
    let complete = true;
    for (const payout of podiumPayouts(podium.categories)) {
      if (!(await this.payOne(podium.week, payout))) complete = false;
    }
    if (complete) {
      await this.deps.podiums.markRewardsPaid(podium.week);
    } else if (podium.payAttempts + 1 >= PODIUM_MAX_ATTEMPTS) {
      await this.deps.podiums.markRewardsPaid(podium.week);
      this.deps.log('error', 'Récompenses RL abandonnées', `Semaine ${podium.week} : versements encore en échec après ${PODIUM_MAX_ATTEMPTS} passages, voir le journal.`);
    } else {
      await this.deps.podiums.recordPayFailure(podium.week);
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

    const unfinished = await this.deps.podiums.findUnfinished(this.nowS() - PODIUM_RESUME_WINDOW_S);
    if (unfinished) return this.finish(unfinished, settings.podiumChannelId);
    if (!podiumDue(now)) return 'not-due';
    const week = parisWeekKey(now);
    const stored = (await this.deps.podiums.find(week)) ?? await this.freeze(week);
    if (typeof stored === 'string') return stored;
    return this.finish(stored, settings.podiumChannelId);
  }

  private async finish(stored: StoredPodium, channelId: string): Promise<PodiumTickOutcome> {
    const { week } = stored;
    if (!stored.baselinesSaved) {
      await this.saveBaselines(stored.snapshots);
      await this.deps.podiums.markBaselinesSaved(week);
    }
    if (!stored.rewardsPaid) await this.pay(stored);
    if (stored.postedAt !== null) return 'already-done';
    if (stored.postAttempts >= PODIUM_MAX_ATTEMPTS) return 'gave-up';

    if (!(await this.deps.podiums.claimPost(week, this.nowS()))) return 'already-done';
    if (isEmpty(stored)) {
      this.deps.log('info', 'Podium RL vide', `Semaine ${week} : aucun membre lié n'a joué, rien n'est publié.`);
      return 'empty';
    }
    try {
      await this.post(channelId, stored, false);
      this.deps.log('info', 'Podium RL publié', `Semaine ${week}, ${stored.participants} participant(s).`);
      return 'posted';
    } catch (error) {
      await this.deps.podiums.releasePost(week);
      this.deps.log('error', 'Podium RL non publié', `Semaine ${week} : ${error instanceof Error ? error.message : String(error)}`);
      return 'post-failed';
    }
  }

  async postTest(): Promise<PodiumTestOutcome> {
    if (!this.deps.players) return { outcome: 'disabled' };
    const settings = await this.deps.config.getRankSettings();
    if (!settings.podiumChannelId) return { outcome: 'no-channel' };
    try {
      const podium = await this.compute(`test-${parisWeekKey(this.deps.now())}`);
      await this.post(settings.podiumChannelId, podium, true);
      return { outcome: 'posted', participants: podium.participants };
    } catch (error) {
      return { outcome: 'failed', error: this.describe(error) };
    }
  }
}
