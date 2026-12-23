import type { TcgPlayerSummary } from './tcg.types';

export type TcgShopBlocker = 'disabled' | 'closed' | 'limit' | 'funds';

export interface TcgShopOffer {
  maxQuantity: number;
  blocker: TcgShopBlocker | null;
  missing: number;
}

type ShopState = Pick<TcgPlayerSummary, 'enabled' | 'shopOpen' | 'balance' | 'weeklyLimit' | 'boughtThisWeek' | 'maxQuantity'>;

export function tcgShopOffer(state: ShopState, price: number): TcgShopOffer {
  const remaining = state.weeklyLimit === null ? state.maxQuantity : Math.max(0, state.weeklyLimit - state.boughtThisWeek);
  const affordable = price > 0 ? Math.floor(Math.max(0, state.balance) / price) : state.maxQuantity;
  const maxQuantity = Math.min(state.maxQuantity, remaining, affordable);
  const missing = Math.max(0, price - state.balance);

  const blocker: TcgShopBlocker | null = !state.enabled
    ? 'disabled'
    : !state.shopOpen
      ? 'closed'
      : remaining === 0
        ? 'limit'
        : affordable === 0
          ? 'funds'
          : null;

  return { maxQuantity: blocker ? 0 : maxQuantity, blocker, missing: blocker === 'funds' ? missing : 0 };
}
