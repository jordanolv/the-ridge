import type { KickoffEditionView, KickoffMatchView } from '../../../src/features/kickoff/kickoff.types';

export type KickoffTab = 'pilote' | 'tableau' | 'classements';

const TABS: readonly KickoffTab[] = ['pilote', 'tableau', 'classements'];

export interface KickoffFocus {
  tab?: string;
  edition?: string;
  match?: string;
}

export type MatchFocus =
  | { kind: 'open'; editionId: string; matchId: string; revealed: boolean }
  | { kind: 'locked' }
  | { kind: 'skipped' }
  | { kind: 'none' };

export const editionMatches = (edition: Pick<KickoffEditionView, 'stages'>): KickoffMatchView[] =>
  [...edition.stages.swiss, ...edition.stages.upper, ...edition.stages.lower, ...edition.stages.final].flatMap(round => round.matches);

export function focusedTab(focus: KickoffFocus | undefined): KickoffTab | null {
  if (focus?.tab && TABS.includes(focus.tab as KickoffTab)) return focus.tab as KickoffTab;
  return focus?.match ? 'tableau' : null;
}

export function matchFocus(focus: KickoffFocus | undefined, board: KickoffEditionView | null): MatchFocus {
  if (!focus?.edition || !focus.match) return { kind: 'none' };
  if (board?.id !== focus.edition) return { kind: 'open', editionId: focus.edition, matchId: focus.match, revealed: false };
  const match = editionMatches(board).find(candidate => candidate.id === focus.match);
  if (match?.state === 'skipped') return { kind: 'skipped' };
  if (!match || !match.watchable) return { kind: 'locked' };
  return { kind: 'open', editionId: board.id, matchId: match.id, revealed: match.state === 'revealed' };
}
