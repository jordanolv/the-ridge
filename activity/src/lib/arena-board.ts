import type { ArenaRoundView, ArenaStandingView, ArenaTableView, Tiebreak } from '../../../src/features/arena/arena.types';

export const BRACKET_COLUMN_MIN_PX = 208;

export type BracketLayout = 'columns' | 'stacked';

export function bracketLayout(width: number, rounds: number): BracketLayout {
  return rounds > 0 && width >= rounds * BRACKET_COLUMN_MIN_PX ? 'columns' : 'stacked';
}

export type RoundProgress = { kind: 'upcoming' } | { kind: 'unseen'; count: number } | { kind: 'played' };

export function roundProgress(round: Pick<ArenaRoundView, 'matches' | 'resolved'>): RoundProgress {
  const unseen = round.matches.filter(match => match.state === 'unseen').length;
  if (unseen > 0) return { kind: 'unseen', count: unseen };
  return round.resolved ? { kind: 'played' } : { kind: 'upcoming' };
}

export function focusedRound(rounds: readonly Pick<ArenaRoundView, 'matches' | 'resolved'>[]): number | null {
  const unseen = rounds.findIndex(round => roundProgress(round).kind === 'unseen');
  if (unseen >= 0) return unseen;
  const upcoming = rounds.findIndex(round => !round.resolved);
  return upcoming >= 0 ? upcoming : null;
}

export function standingRanks(standings: readonly Pick<ArenaStandingView, 'wins' | 'losses'>[], ranks: ArenaTableView['ranks']): number[] {
  if (ranks === 'position') return standings.map((_, index) => index + 1);
  return standings.map(standing => 1 + standings.filter(other => other.wins > standing.wins || (other.wins === standing.wins && other.losses < standing.losses)).length);
}

export const hasVisibleResults = (standings: readonly Pick<ArenaStandingView, 'wins' | 'losses'>[]) => standings.some(standing => standing.wins + standing.losses > 0);

export const TIEBREAK_COLUMNS: Partial<Record<Tiebreak, { short: string; value: (standing: ArenaStandingView) => string }>> = {
  'game-diff': { short: '±', value: standing => signed(standing.gamesWon - standing.gamesLost) },
  'games-won': { short: 'M+', value: standing => String(standing.gamesWon) },
  buchholz: { short: 'Bh', value: standing => String(standing.buchholz) },
};

const signed = (value: number) => (value > 0 ? `+${value}` : String(value));
