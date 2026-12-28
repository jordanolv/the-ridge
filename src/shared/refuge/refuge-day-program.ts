import { fromZonedTime } from 'date-fns-tz';
import { AVALANCHE_ELIMINATION_START_HOUR, AVALANCHE_REGISTRATION_END_HOUR } from '../../features/arcade/avalanche/constants/avalanche.constants';
import { BINGO_SPAWN_HOUR } from '../../features/arcade/bingo/constants/bingo.constants';
import { ENIGME_SPAWN_HOUR } from '../../features/arcade/enigme/constants/enigme.constants';
import { JP_SPAWN_HOUR } from '../../features/arcade/juste-prix/constants/juste-prix.constants';
import type { ScheduledGame } from '../../features/arcade/schedule/models/arcade-schedule.model';
import { NOTIF_GAME_LABELS, type NotifGame } from '../../features/games-hub/games-hub.types';
import type { RefugeProgramItem } from '../../features/refuge/refuge-scene.types';
import { PARIS_TZ, toParisDayYMD } from '../time/day-split';

export interface DayProgramFacts {
  day: string;
  middayGame: ScheduledGame | null;
  liveGames: readonly ScheduledGame[];
  quiz: { enabled: boolean; running: boolean; postHour: number; revealHour: number };
  parties: readonly { name: string; game: string; startsAt: Date; started: boolean }[];
}

const MIDDAY_HOURS: Record<ScheduledGame, number> = {
  bingo: BINGO_SPAWN_HOUR,
  justePrix: JP_SPAWN_HOUR,
  avalanche: AVALANCHE_ELIMINATION_START_HOUR,
  enigme: ENIGME_SPAWN_HOUR,
};

const MIDDAY_DETAILS: Partial<Record<ScheduledGame, string>> = {
  avalanche: `inscriptions jusqu’à ${AVALANCHE_REGISTRATION_END_HOUR}h`,
};

const pad = (value: number) => String(value).padStart(2, '0');

export function parisDayAt(day: string, hourFraction: number): Date {
  const hour = Math.floor(hourFraction);
  const minute = Math.round((hourFraction - hour) * 60);
  return fromZonedTime(`${day}T${pad(hour)}:${pad(minute)}:00`, PARIS_TZ);
}

function labelOf(game: NotifGame): { emoji: string; title: string } {
  const [emoji, ...words] = NOTIF_GAME_LABELS[game].split(' ');
  return { emoji, title: words.join(' ') };
}

export function dayProgram(facts: DayProgramFacts): RefugeProgramItem[] {
  const items: RefugeProgramItem[] = [];
  const game = facts.middayGame;
  if (game) {
    items.push({
      ...labelOf(game),
      detail: MIDDAY_DETAILS[game] ?? null,
      startsAt: parisDayAt(facts.day, MIDDAY_HOURS[game]),
      live: facts.liveGames.includes(game),
    });
  }
  if (facts.quiz.enabled) {
    items.push({
      ...labelOf('quiz'),
      detail: `réponses à ${facts.quiz.revealHour}h`,
      startsAt: parisDayAt(facts.day, facts.quiz.postHour),
      live: facts.quiz.running,
    });
  }
  for (const party of facts.parties) {
    if (!party.started && toParisDayYMD(party.startsAt) !== facts.day) continue;
    items.push({ emoji: '🎉', title: party.name, detail: party.game || null, startsAt: party.startsAt, live: party.started });
  }
  return items.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}
