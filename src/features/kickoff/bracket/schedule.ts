import { fromZonedTime } from 'date-fns-tz';
import { PARIS_TZ, toParisDayYMD } from '../../../shared/time/day-split';

const pad = (value: number) => String(value).padStart(2, '0');

export function parisDayAt(reference: Date, addDays: number, hour: number): Date {
  const [year, month, day] = toParisDayYMD(reference).split('-').map(Number);
  const target = new Date(Date.UTC(year, month - 1, day + addDays));
  const wallClock = `${target.getUTCFullYear()}-${pad(target.getUTCMonth() + 1)}-${pad(target.getUTCDate())}T${pad(hour)}:00:00`;
  return fromZonedTime(wallClock, PARIS_TZ);
}

export function stepSchedule(closesAt: Date, matchHours: readonly number[], steps: number): { steps: Date[]; awardsAt: Date } {
  const perDay = matchHours.length;
  const dates = Array.from({ length: steps }, (_, index) => parisDayAt(closesAt, 1 + Math.floor(index / perDay), matchHours[index % perDay]));
  const lastDay = 1 + Math.floor((steps - 1) / perDay);
  return { steps: dates, awardsAt: parisDayAt(closesAt, lastDay + 1, matchHours[(steps - 1) % perDay]) };
}
