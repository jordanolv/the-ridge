import {
  PrimeScheduledTournament,
  PrimeTournament,
  StoredTournament,
  TournamentEntry,
  TournamentFilters,
  TournamentReminder,
  TournamentSlot,
} from '../rocket-league.types';
import { ANNOUNCE_LEAD_S, FALLBACK_OFFSET_S, REMINDER_LEAD_S } from '../rocket-league.constants';

const MODE_NAMES_BY_GAME_MODE: Record<number, string> = {
  0: 'Soccar',
  1: 'Hoops',
  2: 'Snow Day',
  3: 'Rumble',
  5: 'Dropshot',
  6: 'Heatseeker',
  27: 'Pentathlon',
};

const TEAM_SIZE_PREFIX = /^\s*\d+\s*v\s*\d+\s*/i;
const SECOND_CHANCE = /\(\s*2nd chance\s*\)/i;

export const modeId = (mode: string) => mode.trim().toLowerCase().replace(/\s+/g, '-');

export function slotKey(startTime: number, mode: string, teamSize: number): string {
  return `${startTime}:${modeId(mode)}:${teamSize}`;
}

export function modeOf(tournament: Pick<PrimeTournament, 'Title' | 'GameMode'>): string {
  const fromTitle = (tournament.Title ?? '').replace(SECOND_CHANCE, '').replace(TEAM_SIZE_PREFIX, '').trim();
  return fromTitle || MODE_NAMES_BY_GAME_MODE[tournament.GameMode] || `Mode ${tournament.GameMode}`;
}

const isSecondChance = (tournament: PrimeTournament, scheduleTime: number) =>
  SECOND_CHANCE.test(tournament.Title ?? '') || tournament.StartTime > scheduleTime;

function toSlot(tournament: PrimeTournament): TournamentSlot {
  const mode = modeOf(tournament);
  return {
    key: slotKey(tournament.StartTime, mode, tournament.TeamSize),
    startTime: tournament.StartTime,
    title: `${tournament.TeamSize}v${tournament.TeamSize} ${mode}`,
    mode,
    teamSize: tournament.TeamSize,
    secondChanceTime: null,
  };
}

/**
 * Un créneau Prime regroupe le tournoi principal, son « 2nd Chance » un quart d'heure plus tard
 * et parfois plusieurs tranches de rang du même tournoi : on n'en garde qu'un créneau par heure × mode × format.
 */
export function slotsFromSchedule(schedules: PrimeScheduledTournament[]): TournamentSlot[] {
  const slots = new Map<string, TournamentSlot>();
  for (const schedule of schedules) {
    const tournaments = schedule.Tournaments ?? [];
    for (const tournament of tournaments.filter((t) => !isSecondChance(t, schedule.Time))) {
      const slot = toSlot(tournament);
      if (!slots.has(slot.key)) slots.set(slot.key, slot);
    }
    for (const tournament of tournaments.filter((t) => isSecondChance(t, schedule.Time))) {
      const mode = modeId(modeOf(tournament));
      const main = [...slots.values()].find((slot) =>
        slot.startTime === schedule.Time && modeId(slot.mode) === mode && slot.teamSize === tournament.TeamSize);
      if (main && (main.secondChanceTime === null || tournament.StartTime < main.secondChanceTime)) {
        main.secondChanceTime = tournament.StartTime;
      }
    }
  }
  return [...slots.values()].sort((a, b) => a.startTime - b.startTime);
}

export function estimateFromPreviousWeek(
  observedLastWeek: TournamentSlot[],
  window: { fromS: number; toS: number },
  coverageEnd: number | null,
): TournamentSlot[] {
  const floor = Math.max(window.fromS, coverageEnd ?? -Infinity);
  return observedLastWeek
    .map((slot) => {
      const startTime = slot.startTime + FALLBACK_OFFSET_S;
      return {
        key: slotKey(startTime, slot.mode, slot.teamSize),
        startTime,
        title: slot.title,
        mode: slot.mode,
        teamSize: slot.teamSize,
        secondChanceTime: slot.secondChanceTime === null ? null : slot.secondChanceTime + FALLBACK_OFFSET_S,
      };
    })
    .filter((slot) => slot.startTime > floor && slot.startTime <= window.toS);
}

export function matchesFilters(slot: Pick<TournamentSlot, 'mode' | 'teamSize'>, filters: TournamentFilters): boolean {
  const modeOk = filters.modes.length === 0 || filters.modes.some((mode) => modeId(mode) === modeId(slot.mode));
  const sizeOk = filters.teamSizes.length === 0 || filters.teamSizes.includes(slot.teamSize);
  return modeOk && sizeOk;
}

type ReminderState = Pick<StoredTournament, 'startTime' | 'announcedAt' | 'remindedAt'>;

export function announcementDue(tournament: ReminderState, nowS: number): boolean {
  const left = tournament.startTime - nowS;
  return tournament.announcedAt === null && left > REMINDER_LEAD_S && left <= ANNOUNCE_LEAD_S;
}

export function reminderDue(tournament: ReminderState, nowS: number): boolean {
  const left = tournament.startTime - nowS;
  return tournament.remindedAt === null && left > 0 && left <= REMINDER_LEAD_S;
}

export function secondChanceReminderDue(
  tournament: Pick<StoredTournament, 'secondChanceTime' | 'secondChanceRemindedAt'>,
  nowS: number,
): boolean {
  if (tournament.secondChanceTime === null || tournament.secondChanceRemindedAt !== null) return false;
  const left = tournament.secondChanceTime - nowS;
  return left > 0 && left <= REMINDER_LEAD_S;
}

export function entryStart(tournament: Pick<StoredTournament, 'startTime' | 'secondChanceTime'>, entry: TournamentEntry): number | null {
  return entry === 'main' ? tournament.startTime : tournament.secondChanceTime;
}

export function registrationOpen(
  tournament: Pick<StoredTournament, 'startTime' | 'secondChanceTime'>,
  entry: TournamentEntry,
  nowS: number,
): boolean {
  const start = entryStart(tournament, entry);
  return start !== null && start > nowS;
}

export function reminderFor(
  tournament: Pick<StoredTournament, 'participants' | 'secondChanceParticipants'>,
  entry: TournamentEntry,
  roleId: string | null,
): TournamentReminder | null {
  if (entry === 'main') return { entry, roleId, userIds: tournament.participants };
  const userIds = tournament.secondChanceParticipants.filter((id) => !tournament.participants.includes(id));
  return userIds.length > 0 ? { entry, roleId: null, userIds } : null;
}

export function lastStart(tournament: Pick<StoredTournament, 'startTime' | 'secondChanceTime'>): number {
  return Math.max(tournament.startTime, tournament.secondChanceTime ?? 0);
}
