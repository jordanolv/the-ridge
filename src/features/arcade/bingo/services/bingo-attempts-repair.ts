export interface MiddayGamesCounters {
  userId: string;
  name: string;
  bingoWins: number;
  bingoAttempts: number;
  avalancheAttempts: number;
  justePrixAttempts: number;
  enigmeAttempts: number;
}

export interface BingoAttemptsFix {
  userId: string;
  name: string;
  wins: number;
  before: number;
  after: number;
}

export function planBingoAttemptsRepair(rows: MiddayGamesCounters[]): BingoAttemptsFix[] {
  const fixes: BingoAttemptsFix[] = [];
  for (const row of rows) {
    const ceiling = Math.max(row.bingoWins, row.avalancheAttempts, row.justePrixAttempts, row.enigmeAttempts);
    if (row.bingoAttempts > 0 && row.bingoAttempts > ceiling) {
      fixes.push({ userId: row.userId, name: row.name, wins: row.bingoWins, before: row.bingoAttempts, after: ceiling });
    }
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
