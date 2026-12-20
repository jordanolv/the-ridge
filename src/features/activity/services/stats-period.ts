import { parisMidnightUTC, toParisDayYMD } from '../../../shared/time/day-split';
import type { StatsGranularity, StatsPeriod } from '../activity.types';

export const DEFAULT_STATS_PERIOD: StatsPeriod = '30d';

const PERIOD_DAYS: Record<Exclude<StatsPeriod, 'all'>, number> = { '7d': 7, '30d': 30 };

const DAILY_SPAN = 30;
const WEEKLY_SPAN = 182;

export interface StatsTimeline {
  granularity: StatsGranularity;
  buckets: string[];
}

export interface DatedAmount {
  date: Date;
  amount: number;
}

export function parseStatsPeriod(value: unknown): StatsPeriod | null {
  if (value === undefined || value === '') return DEFAULT_STATS_PERIOD;
  return value === '7d' || value === '30d' || value === 'all' ? value : null;
}

const noonUTC = (ymd: string) => {
  const [year, month, day] = ymd.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day, 12));
};

const ymdOf = (date: Date) => date.toISOString().slice(0, 10);

function addDays(ymd: string, days: number): string {
  const date = noonUTC(ymd);
  date.setUTCDate(date.getUTCDate() + days);
  return ymdOf(date);
}

const mondayOf = (ymd: string) => addDays(ymd, -((noonUTC(ymd).getUTCDay() + 6) % 7));

const monthOf = (ymd: string) => `${ymd.slice(0, 7)}-01`;

function addMonths(ymd: string, months: number): string {
  const date = noonUTC(ymd);
  date.setUTCMonth(date.getUTCMonth() + months);
  return ymdOf(date);
}

const BUCKET_OF: Record<StatsGranularity, (ymd: string) => string> = { day: ymd => ymd, week: mondayOf, month: monthOf };

const daySpan = (from: string, to: string) => Math.round((noonUTC(to).getTime() - noonUTC(from).getTime()) / 86_400_000) + 1;

function series(first: string, last: string, next: (ymd: string) => string): string[] {
  const buckets: string[] = [];
  for (let bucket = first; bucket <= last; bucket = next(bucket)) buckets.push(bucket);
  return buckets;
}

const lastDays = (today: string, days: number) => series(addDays(today, 1 - days), today, ymd => addDays(ymd, 1));

/** Minuit à Paris du premier jour couvert, `null` quand la période remonte à l'origine. */
export function periodStart(period: StatsPeriod, now = new Date()): Date | null {
  if (period === 'all') return null;
  return parisMidnightUTC(addDays(toParisDayYMD(now), 1 - PERIOD_DAYS[period]));
}

/**
 * Colonnes des graphiques. « Tout » part de la première activité datée : en jours sur
 * un mois, en semaines jusqu'à six mois, en mois au-delà, pour garder des barres lisibles.
 */
export function statsTimeline(period: StatsPeriod, firstActivity: Date | null, now = new Date()): StatsTimeline {
  const today = toParisDayYMD(now);
  if (period !== 'all') return { granularity: 'day', buckets: lastDays(today, PERIOD_DAYS[period]) };

  const first = firstActivity ? toParisDayYMD(firstActivity) : today;
  const span = daySpan(first, today);
  if (span <= DAILY_SPAN) return { granularity: 'day', buckets: lastDays(today, DAILY_SPAN) };
  if (span <= WEEKLY_SPAN) return { granularity: 'week', buckets: series(mondayOf(first), mondayOf(today), ymd => addDays(ymd, 7)) };
  return { granularity: 'month', buckets: series(monthOf(first), monthOf(today), ymd => addMonths(ymd, 1)) };
}

/** Somme par colonne ; ce qui tombe hors de la frise est ignoré. */
export function bucketTotals(entries: DatedAmount[], timeline: StatsTimeline): number[] {
  const bucketOf = BUCKET_OF[timeline.granularity];
  const totals = new Map(timeline.buckets.map(bucket => [bucket, 0]));
  for (const entry of entries) {
    const bucket = bucketOf(toParisDayYMD(new Date(entry.date)));
    const total = totals.get(bucket);
    if (total !== undefined) totals.set(bucket, total + entry.amount);
  }
  return [...totals.values()];
}

export function sumSince(entries: DatedAmount[], since: Date): number {
  return entries.reduce((total, entry) => (new Date(entry.date) >= since ? total + entry.amount : total), 0);
}

export function firstDate(...histories: DatedAmount[][]): Date | null {
  let first: Date | null = null;
  for (const entry of histories.flat()) {
    const date = new Date(entry.date);
    if (!first || date < first) first = date;
  }
  return first;
}
