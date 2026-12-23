import type { TcgBuyResult, TcgOpenResult, TcgPlayerSummary, TcgRecycleView, TcgWeeklyResult } from '../tcg.types';
import { tcgRewards } from './tcg-rewards.runtime';
import { TcgBoosterRepository } from '../repositories/tcg-booster.repository';
import { tcgOpenings, tcgPlayer, tcgPurchases } from './tcg-boosters.runtime';
import type { TcgBoosterSource } from './tcg-opening.store';

const summaryOrNull = (guildId: string, userId: string): Promise<TcgPlayerSummary | null> =>
  tcgPlayer()
    .summary(guildId, userId)
    .catch(error => {
      console.error('[TCG] résumé du joueur indisponible :', error);
      return null;
    });

export const TcgActivityService = {
  summary(guildId: string, userId: string): Promise<TcgPlayerSummary> {
    return tcgPlayer().summary(guildId, userId);
  },

  async buy(guildId: string, userId: string, input: { boosterId: string; quantity: number; requestId: string }): Promise<TcgBuyResult> {
    const result = await tcgPurchases().buy({ guildId, userId, ...input });
    const summary = await summaryOrNull(guildId, userId);
    if ('reason' in result) return { ok: false, reason: result.reason, summary };
    return { ok: true, replayed: result.replayed, quantity: result.purchase.quantity, total: result.purchase.total, summary };
  },

  async open(guildId: string, userId: string, input: { boosterId: string; source: TcgBoosterSource; requestId: string }): Promise<TcgOpenResult> {
    let result: Awaited<ReturnType<ReturnType<typeof tcgOpenings>['open']>>;
    try {
      result = await tcgOpenings().open({ guildId, userId, ...input });
    } catch (error) {
      console.error('[TCG] ouverture interrompue, reprise par le cron :', error);
      return { ok: false, reason: 'busy', summary: await summaryOrNull(guildId, userId) };
    }
    const summary = await summaryOrNull(guildId, userId);
    if (result.status === 'refused') return { ok: false, reason: result.reason, summary };
    const { opening, replayed } = result;
    const [cards, booster] = await Promise.all([tcgPlayer().revealed(guildId, opening.cards), TcgBoosterRepository.find(guildId, opening.boosterId)]);
    return {
      ok: true,
      opening: {
        openingId: opening.openingId,
        replayed,
        booster: { name: booster?.name ?? 'Booster', icon: booster?.icon ?? '', accentColor: booster?.accentColor ?? '#F5C451' },
        cards,
      },
      summary,
    };
  },

  async claimWeekly(guildId: string, userId: string): Promise<TcgWeeklyResult> {
    const result = await tcgRewards().claimWeekly(guildId, userId);
    const summary = await summaryOrNull(guildId, userId);
    return 'reason' in result ? { ok: false, reason: result.reason, summary } : { ok: true, boosters: result.boosters, summary };
  },

  async recycle(guildId: string, userId: string): Promise<TcgRecycleView> {
    const result = await tcgRewards().recycle(guildId, userId);
    const summary = await summaryOrNull(guildId, userId);
    if ('reason' in result) return { ok: false, reason: result.reason, summary };
    return { ok: true, cards: result.cards, fragmentsGained: result.fragmentsGained, boostersGained: result.gain.boosters, summary };
  },

  async ownOpening(openingId: string, userId: string): Promise<boolean> {
    const opening = await tcgOpenings().find(openingId);
    return opening?.userId === userId && opening.state === 'opened';
  },
};
