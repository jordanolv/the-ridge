import type { DailyStreakHighlight, DailyStreakReached } from './server-highlights.types';

export type DailyStreakAnnouncer = (event: DailyStreakReached) => Promise<DailyStreakHighlight | null>;

let announcer: DailyStreakAnnouncer | null = null;

export function provideDailyStreakAnnouncer(next: DailyStreakAnnouncer | null): void {
  announcer = next;
}

export async function announceDailyStreak(event: DailyStreakReached): Promise<DailyStreakHighlight | null> {
  if (!announcer) return null;
  try {
    return await announcer(event);
  } catch {
    return null;
  }
}
