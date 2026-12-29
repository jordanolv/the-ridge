import type { ArenaEditionRecord } from '../arena.ports';
import type { AnyDiscipline } from '../discipline';
import type { ArenaMatch } from '../formats/format.types';
import { matchRoundName } from '../formats/tournament';
import { tournamentOf } from './arena-view';

const NUMBERED_STAGES: ReadonlySet<ArenaMatch['stage']> = new Set(['upper', 'lower']);
const STAGE_ORDER = { swiss: 0, group: 0, league: 0, upper: 1, lower: 2, final: 3 } as const;

export function byBracketOrder(left: ArenaMatch, right: ArenaMatch): number {
  return left.phase - right.phase || STAGE_ORDER[left.stage] - STAGE_ORDER[right.stage] || left.round - right.round || (left.group ?? 0) - (right.group ?? 0) || left.slot - right.slot;
}

export const byDayOrder = (left: ArenaMatch, right: ArenaMatch) => left.step - right.step || byBracketOrder(left, right);

export const capitalize = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

export const headline = (name: string) => name.split(' · ').map(capitalize).join(' · ');

export const roundTitle = (edition: Pick<ArenaEditionRecord, 'format' | 'entrants' | 'matches'>, match: ArenaMatch) => headline(matchRoundName(tournamentOf(edition), match));

export function bestOfLabel(discipline: AnyDiscipline, bestOf: number): string {
  const unit = discipline.view.gameLabel.toLowerCase();
  return bestOf === 1 ? `en 1 ${unit}` : `au meilleur des ${bestOf} ${unit}s`;
}

export function sharedBestOf(matches: readonly ArenaMatch[]): number | null {
  const [first] = matches;
  return first && matches.every(match => match.bestOf === first.bestOf) ? first.bestOf : null;
}

/** Numéro d'un match à élimination, seulement quand son tour en compte plusieurs : les « Vainqueur (…) » y renvoient. */
export function matchNumber(edition: Pick<ArenaEditionRecord, 'matches'>, match: ArenaMatch): number | null {
  if (!NUMBERED_STAGES.has(match.stage)) return null;
  const siblings = edition.matches.filter(candidate => candidate.phase === match.phase && candidate.stage === match.stage && candidate.round === match.round && !candidate.bye);
  return siblings.length > 1 ? match.slot + 1 : null;
}

export function matchReference(edition: Pick<ArenaEditionRecord, 'format' | 'entrants' | 'matches'>, match: ArenaMatch): string {
  const number = matchNumber(edition, match);
  return number ? `${roundTitle(edition, match)}, match ${number}` : roundTitle(edition, match);
}

export interface RoundGroup {
  step: number;
  title: string;
  matches: ArenaMatch[];
}

export function groupByRound(edition: Pick<ArenaEditionRecord, 'format' | 'entrants' | 'matches'>, matches: readonly ArenaMatch[]): RoundGroup[] {
  const groups = new Map<string, RoundGroup>();
  for (const match of matches) {
    const title = roundTitle(edition, match);
    const key = `${match.step}:${title}`;
    const group = groups.get(key) ?? { step: match.step, title, matches: [] };
    group.matches.push(match);
    groups.set(key, group);
  }
  return [...groups.values()];
}
