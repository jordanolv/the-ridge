import { announceDailyStreak } from '../../../shared/highlights/daily-streak-highlights';
import type { DailyStreakHighlight, DailyStreakReached } from '../../../shared/highlights/server-highlights.types';
import { LogService } from '../../../shared/logs/logs.service';
import { nextParisMidnightAfter, parisMidnightUTC, toParisDayYMD } from '../../../shared/time/day-split';
import { awardExpeditions, type ExpeditionAwardResult } from '../../peak-hunters/services/expedition.service';
import { dropMountain, type MountainDropResult } from '../../peak-hunters/services/mountain.service';
import type { ExpeditionTier } from '../../peak-hunters/types/peak-hunters.types';
import UserModel from '../models/user.model';
import { DailyStoryService } from './daily-story.service';

export const DAILY_MAX_MONEY = 10;
export const DAILY_MAX_XP = 100;

const EXPEDITION_CHANCES = [
  { count: 0, weight: 40 },
  { count: 1, weight: 40 },
  { count: 2, weight: 15 },
  { count: 3, weight: 5 },
] as const;

export interface DailyAccountSnapshot {
  lastDailyClaimDate?: Date | null;
  totalDailies: number;
  dailyStreak: number;
  lastActivityDate?: Date | null;
}

export interface DailyStatusSnapshot {
  hasAccount: boolean;
  canClaim: boolean;
  nextAvailableAt: number | null;
  lastClaimedAt: number | null;
  totalDailies: number;
  streak: number;
}

export interface DailyClaimOutcome {
  ok: true;
  money: number;
  xp: number;
  expeditions: { count: number; tiers: ExpeditionTier[]; summary: string };
  mountain: MountainDropResult | null;
  story: string | null;
  balance: number;
  status: DailyStatusSnapshot;
  /** Palier de série atteint par ce daily et sort de son annonce publique ; null hors palier ou sans Vie du serveur. */
  streakHighlight: DailyStreakHighlight | null;
}

export interface DailyClaimRejection {
  ok: false;
  reason: 'already-claimed' | 'no-account';
  status: DailyStatusSnapshot;
}

export type DailyClaimExecution = DailyClaimOutcome | DailyClaimRejection;

export interface DailyClaimDeps {
  now: () => Date;
  rollMoney: () => number;
  rollXp: () => number;
  rollExpeditions: () => number;
  tryAtomicClaim: (
    userId: string,
    todayMidnight: Date,
    claimedAt: Date,
    reward: { money: number; xp: number },
  ) => Promise<{ money: number; account: DailyAccountSnapshot } | null>;
  findAccount: (userId: string) => Promise<DailyAccountSnapshot | null>;
  logEconomy: (userId: string, money: number) => Promise<void>;
  awardExpeditions: (userId: string, count: number) => Promise<ExpeditionAwardResult>;
  logExpeditions: (userId: string, count: number, summary: string) => Promise<void>;
  dropMountain: (userId: string) => Promise<MountainDropResult | null>;
  generateStory: (displayName: string, money: number, xp: number, expeditions: number) => Promise<string | null>;
  announceStreak?: (event: DailyStreakReached) => Promise<DailyStreakHighlight | null>;
}

function randomUpTo(max: number): number {
  return Math.floor(Math.random() * (max + 1));
}

function rollExpeditionCount(): number {
  const roll = Math.random() * 100;
  let cumulative = 0;
  for (const { count, weight } of EXPEDITION_CHANCES) {
    cumulative += weight;
    if (roll < cumulative) return count;
  }
  return 0;
}

export function computeDailyStatus(account: DailyAccountSnapshot | null, now: Date): DailyStatusSnapshot {
  if (!account) {
    return { hasAccount: false, canClaim: false, nextAvailableAt: null, lastClaimedAt: null, totalDailies: 0, streak: 0 };
  }
  const todayMidnight = parisMidnightUTC(toParisDayYMD(now));
  const lastClaim = account.lastDailyClaimDate ?? null;
  const canClaim = !lastClaim || lastClaim.getTime() < todayMidnight.getTime();
  return {
    hasAccount: true,
    canClaim,
    nextAvailableAt: canClaim ? null : nextParisMidnightAfter(now).getTime(),
    lastClaimedAt: lastClaim ? lastClaim.getTime() : null,
    totalDailies: account.totalDailies,
    streak: account.dailyStreak,
  };
}

function shiftDay(dayYMD: string, days: number): string {
  const [y, m, d] = dayYMD.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

const DAY_MS = 24 * 60 * 60 * 1000;

const daysBetween = (fromYMD: string, toYMD: string) => Math.round((Date.parse(toYMD) - Date.parse(fromYMD)) / DAY_MS);

/** `dailyStreak` n'est remis à zéro qu'au prochain message ou passage en vocal : une série dont le dernier jour actif précède hier est déjà rompue. */
export function streakReached(userId: string, account: DailyAccountSnapshot, now: Date): DailyStreakReached | null {
  const streak = account.dailyStreak;
  if (!Number.isInteger(streak) || streak < 1 || !account.lastActivityDate) return null;
  const lastActiveDay = toParisDayYMD(account.lastActivityDate);
  const idleDays = daysBetween(lastActiveDay, toParisDayYMD(now));
  if (idleDays < 0 || idleDays > 1) return null;
  return { userId, streak, seriesStartDay: shiftDay(lastActiveDay, -(streak - 1)) };
}

async function announceStreakOf(userId: string, account: DailyAccountSnapshot, now: Date, deps: DailyClaimDeps): Promise<DailyStreakHighlight | null> {
  const event = streakReached(userId, account, now);
  if (!event || !deps.announceStreak) return null;
  return deps.announceStreak(event).catch(() => null);
}

export async function claimDailyWith(userId: string, displayName: string, deps: DailyClaimDeps): Promise<DailyClaimExecution> {
  const now = deps.now();
  const todayMidnight = parisMidnightUTC(toParisDayYMD(now));
  const money = Math.max(0, Math.min(DAILY_MAX_MONEY, Math.trunc(deps.rollMoney())));
  const xp = Math.max(0, Math.min(DAILY_MAX_XP, Math.trunc(deps.rollXp())));
  const expeditionsCount = Math.max(0, Math.trunc(deps.rollExpeditions()));

  const claimed = await deps.tryAtomicClaim(userId, todayMidnight, now, { money, xp });
  if (!claimed) {
    const account = await deps.findAccount(userId);
    return {
      ok: false,
      reason: account ? 'already-claimed' : 'no-account',
      status: computeDailyStatus(account, now),
    };
  }

  await deps.logEconomy(userId, money);

  let awarded: ExpeditionAwardResult = { tiers: [], summary: '' };
  if (expeditionsCount > 0) {
    awarded = await deps.awardExpeditions(userId, expeditionsCount);
    await deps.logExpeditions(userId, expeditionsCount, awarded.summary);
  }

  const [mountain, story, streakHighlight] = await Promise.all([
    deps.dropMountain(userId),
    deps.generateStory(displayName, money, xp, expeditionsCount),
    announceStreakOf(userId, claimed.account, now, deps),
  ]);

  return {
    ok: true,
    money,
    xp,
    expeditions: { count: expeditionsCount, tiers: awarded.tiers, summary: awarded.summary },
    mountain,
    story,
    balance: Math.round(claimed.money),
    status: computeDailyStatus(claimed.account, now),
    streakHighlight,
  };
}

function toSnapshot(user: { stats?: { lastDailyClaimDate?: Date; totalDailies?: number; dailyStreak?: number; lastActivityDate?: Date } }): DailyAccountSnapshot {
  return {
    lastDailyClaimDate: user.stats?.lastDailyClaimDate ?? null,
    totalDailies: user.stats?.totalDailies ?? 0,
    dailyStreak: user.stats?.dailyStreak ?? 0,
    lastActivityDate: user.stats?.lastActivityDate ?? null,
  };
}

const runtimeDeps: DailyClaimDeps = {
  now: () => new Date(),
  rollMoney: () => randomUpTo(DAILY_MAX_MONEY),
  rollXp: () => randomUpTo(DAILY_MAX_XP),
  rollExpeditions: rollExpeditionCount,
  async tryAtomicClaim(userId, todayMidnight, claimedAt, reward) {
    const updated = await UserModel.findOneAndUpdate(
      {
        discordId: userId,
        $or: [{ 'stats.lastDailyClaimDate': null }, { 'stats.lastDailyClaimDate': { $lt: todayMidnight } }],
      },
      {
        $inc: {
          'profil.money': reward.money,
          'profil.exp': reward.xp,
          'stats.totalDailies': 1,
        },
        $set: {
          'stats.lastDailyClaimDate': claimedAt,
        },
      },
      { new: true },
    );
    if (!updated) return null;
    return { money: updated.profil?.money ?? 0, account: toSnapshot(updated) };
  },
  async findAccount(userId) {
    const user = await UserModel.findOne(
      { discordId: userId },
      { 'stats.lastDailyClaimDate': 1, 'stats.totalDailies': 1, 'stats.dailyStreak': 1 },
    );
    return user ? toSnapshot(user) : null;
  },
  logEconomy: (userId, money) => LogService.economy(userId, money, 'Daily', 'Daily', 'mint'),
  awardExpeditions,
  logExpeditions: (userId, count, summary) =>
    LogService.info(
      `<@${userId}> a reçu **${count} expédition${count > 1 ? 's' : ''}** ${summary}`,
      { feature: 'Daily', title: '🗺️ Expéditions gagnées' },
    ),
  dropMountain,
  generateStory: (displayName, money, xp, expeditions) => DailyStoryService.generate(displayName, money, xp, expeditions),
  announceStreak: announceDailyStreak,
};

export class DailyService {
  static async status(userId: string, now = new Date()): Promise<DailyStatusSnapshot> {
    const account = await runtimeDeps.findAccount(userId);
    return computeDailyStatus(account, now);
  }

  static claim(userId: string, displayName: string): Promise<DailyClaimExecution> {
    return claimDailyWith(userId, displayName, runtimeDeps);
  }
}
