import { BINGO_PARTICIPATION_FRAGMENTS, BINGO_REWARD } from '../constants/bingo.constants';

export interface BingoWin {
  key: string;
  winnerId: string;
  guessers: readonly string[];
  guessCount: number;
}

/** Chaque versement écrit son reçu avec lui : rejoué avec le même reçu, il ne verse rien de plus. Une erreur remonte. */
export interface BingoWinPayouts {
  mint(userId: string, amount: number, reason: string, receipt: string): Promise<void>;
  recordWin(userId: string, receipt: string): Promise<void>;
  expeditions(userId: string, count: number, receipt: string): Promise<string>;
  participation(userId: string, fragments: number, receipt: string): Promise<void>;
  result(winnerId: string, details: Record<string, number>, receipt: string): Promise<void>;
  countGame(receipt: string): Promise<void>;
}

export const bingoGameKey = (startedAt: Date) => `bingo:${startedAt.getTime()}`;

export async function payBingoWin(payouts: BingoWinPayouts, win: BingoWin): Promise<string> {
  const { key, winnerId } = win;
  const players = new Set(win.guessers);
  await payouts.mint(winnerId, BINGO_REWARD.money, 'Bingo — gain', `${key}:gain`);
  await payouts.recordWin(winnerId, `${key}:win`);
  const expeditions = await payouts.expeditions(winnerId, BINGO_REWARD.expeditions, `${key}:expeditions`);
  await payouts.result(winnerId, { attempts: win.guessCount, players: players.size }, key);
  for (const participantId of players) {
    if (participantId !== winnerId) await payouts.participation(participantId, BINGO_PARTICIPATION_FRAGMENTS, `${key}:participation`);
  }
  await payouts.countGame(key);
  return expeditions;
}
