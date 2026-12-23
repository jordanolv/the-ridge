import { fromZonedTime } from 'date-fns-tz';
import { PARIS_TZ, toParisDayYMD } from '../../../shared/time/day-split';

const pad = (value: number) => String(value).padStart(2, '0');

export function parisDayAt(reference: Date, addDays: number, hour: number): Date {
  const [year, month, day] = toParisDayYMD(reference).split('-').map(Number);
  const target = new Date(Date.UTC(year, month - 1, day + addDays));
  const wallClock = `${target.getUTCFullYear()}-${pad(target.getUTCMonth() + 1)}-${pad(target.getUTCDate())}T${pad(hour)}:00:00`;
  return fromZonedTime(wallClock, PARIS_TZ);
}

export function roundSchedule(startsAt: Date, roundHour: number, rounds: number): { rounds: Date[]; awardsAt: Date } {
  const dates = Array.from({ length: rounds }, (_, index) => parisDayAt(startsAt, index + 1, roundHour));
  return { rounds: dates, awardsAt: parisDayAt(startsAt, rounds + 1, roundHour) };
}
