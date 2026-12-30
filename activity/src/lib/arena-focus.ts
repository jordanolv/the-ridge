import type { ArenaEditionView, ArenaMatchView } from '../../../src/features/arena/arena.types';

export type ArenaTab = 'profil' | 'tableau' | 'classements';

const TABS: readonly ArenaTab[] = ['profil', 'tableau', 'classements'];
const TAB_ALIASES: Record<string, ArenaTab> = { pilote: 'profil' };

export interface ArenaFocus {
  tab?: string;
  edition?: string;
  match?: string;
}

export type MatchFocus =
  | { kind: 'open'; editionId: string; matchId: string; revealed: boolean }
  | { kind: 'locked' }
  | { kind: 'skipped' }
  | { kind: 'none' };

export const editionMatches = (edition: Pick<ArenaEditionView, 'phases'>): ArenaMatchView[] =>
  edition.phases.flatMap(phase => phase.sections.flatMap(section => section.rounds.flatMap(round => round.matches)));

export function focusedTab(focus: ArenaFocus | undefined): ArenaTab | null {
  const tab = focus?.tab ? (TAB_ALIASES[focus.tab] ?? focus.tab) : null;
  if (tab && TABS.includes(tab as ArenaTab)) return tab as ArenaTab;
  return focus?.match ? 'tableau' : null;
}

export function matchFocus(focus: ArenaFocus | undefined, board: ArenaEditionView | null): MatchFocus {
  if (!focus?.edition || !focus.match) return { kind: 'none' };
  if (board?.id !== focus.edition) return { kind: 'open', editionId: focus.edition, matchId: focus.match, revealed: false };
  const match = editionMatches(board).find(candidate => candidate.id === focus.match);
  if (match?.state === 'skipped') return { kind: 'skipped' };
  if (!match || !match.watchable) return { kind: 'locked' };
  return { kind: 'open', editionId: board.id, matchId: match.id, revealed: match.state === 'revealed' };
}
