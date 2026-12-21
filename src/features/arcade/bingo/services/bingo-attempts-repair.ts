export interface MiddayGamesCounters {
  userId: string;
  name: string;
  bingoWins: number;
  bingoAttempts: number;
  avalancheAttempts: number;
  justePrixAttempts: number;
  enigmeAttempts: number;
}

export interface BingoHistory {
  wonGames: number;
  unwonGamesBound: number;
}

export interface BingoAttemptsFix {
  userId: string;
  name: string;
  wins: number;
  before: number;
  after: number;
  ceiling: number;
}

export const BINGO_EXPIRY_SINCE = '2026-08-31';

const DAY_MS = 86_400_000;

export function unwonBingoBound(todayYMD: string): number {
  const days = Math.floor((Date.parse(todayYMD) - Date.parse(BINGO_EXPIRY_SINCE)) / DAY_MS) + 1;
  return Number.isFinite(days) ? Math.max(0, days) : 0;
}

export function maxPossibleBingoGames(history: BingoHistory): number {
  return history.wonGames + history.unwonGamesBound;
}

export function planBingoAttemptsRepair(rows: MiddayGamesCounters[], history: BingoHistory): BingoAttemptsFix[] {
  if (history.wonGames <= 0) return [];
  const ceiling = maxPossibleBingoGames(history);
  const fixes: BingoAttemptsFix[] = [];
  for (const row of rows) {
    if (row.bingoAttempts <= ceiling || row.bingoWins > history.wonGames) continue;
    const otherGames = Math.max(row.avalancheAttempts, row.justePrixAttempts, row.enigmeAttempts);
    const estimate = otherGames > 0 ? otherGames : history.wonGames;
    const after = Math.min(Math.max(estimate, row.bingoWins), history.wonGames);
    fixes.push({ userId: row.userId, name: row.name, wins: row.bingoWins, before: row.bingoAttempts, after, ceiling });
  }
  return fixes.sort((a, b) => b.before - b.after - (a.before - a.after));
}

export interface ConfirmedBingoAttempts {
  userId: string;
  before: number;
}

export function keepConfirmedFixes(planned: BingoAttemptsFix[], confirmed: ConfirmedBingoAttempts[]): BingoAttemptsFix[] {
  const confirmedBefore = new Map(confirmed.map((c) => [c.userId, c.before]));
  return planned.filter((fix) => confirmedBefore.get(fix.userId) === fix.before);
}
