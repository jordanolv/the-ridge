import { parisMidnightUTC, toParisDayYMD } from '../../../shared/time/day-split';
import type { ChristmasWindow } from '../christmas-gift.types';

export const parisYear = (now: Date): number => Number(toParisDayYMD(now).slice(0, 4));

export function christmasWindow(now: Date): ChristmasWindow {
  const year = parisYear(now);
  const opensAt = parisMidnightUTC(`${year}-12-25`);
  const closesAt = parisMidnightUTC(`${year}-12-26`);
  const phase = now < opensAt ? 'before' : now < closesAt ? 'open' : 'ended';
  return { phase, year, opensAt, closesAt };
}

export const unixSeconds = (date: Date): number => Math.floor(date.getTime() / 1000);
