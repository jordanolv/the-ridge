import { fromZonedTime } from 'date-fns-tz';
import { PARIS_TZ, toParisDayYMD } from '../../../shared/time/day-split';
import { DAY_S, SCHEDULE_SYNC_TIMES, SCHEDULE_SYNC_WINDOW_S } from '../rocket-league.constants';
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

export function nextScheduleSlot(now: Date): Date {
  const days = [now, new Date(now.getTime() + DAY_S * 1000)].map(toParisDayYMD);
  return days
    .flatMap((day) => SCHEDULE_SYNC_TIMES.map((time) => scheduleSlotStart(`${day}T${time}`)))
    .find((start) => start > now)!;
}
