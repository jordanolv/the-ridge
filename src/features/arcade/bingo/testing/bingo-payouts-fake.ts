import type { BingoWinPayouts } from '../services/bingo-settlement';

type Step = keyof BingoWinPayouts;

export function memoryPayouts(failAt: { step: Step; times: number } | null = null) {
  const receipts = new Set<string>();
  const money = new Map<string, number>();
  const wins = new Map<string, number>();
  const fragments = new Map<string, number>();
  const results: string[] = [];
  let games = 0;
  let failures = failAt?.times ?? 0;
  const once = async (step: Step, scope: string, receipt: string, apply: () => void) => {
    await new Promise(resolve => setImmediate(resolve));
    if (failAt?.step === step && failures > 0) {
      failures--;
      throw new Error(`panne simulée : ${step}`);
    }
    const key = `${scope}|${receipt}`;
    if (receipts.has(key)) return;
    receipts.add(key);
    apply();
  };
  const add = (map: Map<string, number>, userId: string, amount: number) => map.set(userId, (map.get(userId) ?? 0) + amount);
  const payouts: BingoWinPayouts = {
    mint: (userId, amount, _reason, receipt) => once('mint', userId, receipt, () => add(money, userId, amount)),
    recordWin: (userId, receipt) => once('recordWin', userId, receipt, () => add(wins, userId, 1)),
    expeditions: async (userId, count, receipt) => {
      await once('expeditions', userId, receipt, () => add(money, userId, count * 10));
      return `→ +${count * 10}`;
    },
    participation: (userId, amount, receipt) => once('participation', userId, receipt, () => add(fragments, userId, amount)),
    result: (winnerId, _details, receipt) => once('result', 'results', receipt, () => results.push(winnerId)),
    countGame: receipt => once('countGame', 'games', receipt, () => void games++),
  };
  return { payouts, money, wins, fragments, results, games: () => games };
}
