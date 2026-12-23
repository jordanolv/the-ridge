import { fromZonedTime } from 'date-fns-tz';
import { PARIS_TZ, toParisDayYMD } from '../../../shared/time/day-split';
import { SCHEDULE_SYNC_TIMES, SCHEDULE_SYNC_WINDOW_S } from '../rocket-league.constants';
import { parisMinuteOfDay, parseShopTime } from './shop.rules';

const minuteOf = (time: string) => parseShopTime(time)!;

/** Clé `AAAA-MM-JJTHH:MM` (heure de Paris) : son ordre alphabétique est l'ordre chronologique. */
export function dueScheduleSlot(now: Date): string | null {
  const minute = parisMinuteOfDay(now);
  const slot = SCHEDULE_SYNC_TIMES.find((time) => minute >= minuteOf(time) && minute < minuteOf(time) + SCHEDULE_SYNC_WINDOW_S / 60);
  return slot ? `${toParisDayYMD(now)}T${slot}` : null;
}

export function scheduleSlotStart(slot: string): Date {
  return fromZonedTime(`${slot}:00`, PARIS_TZ);
}

function nextDayYMD(dayYMD: string): string {
  const [year, month, day] = dayYMD.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
}

export function nextScheduleSlot(now: Date): Date {
  const today = toParisDayYMD(now);
  const days = [today, nextDayYMD(today)];
  return days
    .flatMap((day) => SCHEDULE_SYNC_TIMES.map((time) => scheduleSlotStart(`${day}T${time}`)))
    .find((start) => start > now)!;
}
