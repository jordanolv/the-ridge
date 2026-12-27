import type { ArenaRoundView, ArenaStandingView, Tiebreak } from '../../../src/features/arena/arena.types';

export const BRACKET_COLUMN_MIN_PX = 208;

export type BracketLayout = 'columns' | 'stacked';

/** Un tableau à élimination ne s’affiche en colonnes que si chaque tour garde une carte lisible, sinon tour par tour. */
export function bracketLayout(width: number, rounds: number): BracketLayout {
  return rounds > 0 && width >= rounds * BRACKET_COLUMN_MIN_PX ? 'columns' : 'stacked';
}

export type RoundProgress = { kind: 'upcoming' } | { kind: 'unseen'; count: number } | { kind: 'played' };

export function roundProgress(round: Pick<ArenaRoundView, 'matches' | 'resolved'>): RoundProgress {
  const unseen = round.matches.filter(match => match.state === 'unseen').length;
  if (unseen > 0) return { kind: 'unseen', count: unseen };
  return round.resolved ? { kind: 'played' } : { kind: 'upcoming' };
}

/** La journée à mettre en avant : la première qui reste à regarder, sinon la prochaine à jouer. */
export function focusedRound(rounds: readonly Pick<ArenaRoundView, 'matches' | 'resolved'>[]): number | null {
  const unseen = rounds.findIndex(round => roundProgress(round).kind === 'unseen');
  if (unseen >= 0) return unseen;
  const upcoming = rounds.findIndex(round => !round.resolved);
  return upcoming >= 0 ? upcoming : null;
}

export const hasVisibleResults = (standings: readonly Pick<ArenaStandingView, 'wins' | 'losses'>[]) => standings.some(standing => standing.wins + standing.losses > 0);

export const TIEBREAK_COLUMNS: Partial<Record<Tiebreak, { short: string; value: (standing: ArenaStandingView) => string }>> = {
  'game-diff': { short: '±', value: standing => signed(standing.gamesWon - standing.gamesLost) },
  'games-won': { short: 'M+', value: standing => String(standing.gamesWon) },
  buchholz: { short: 'Bh', value: standing => String(standing.buchholz) },
};

const signed = (value: number) => (value > 0 ? `+${value}` : String(value));
