export const CHRISTMAS_GIFT_TIERS = ['genereux', 'grand-cru', 'tresor', 'jackpot'] as const;
export type ChristmasGiftTierId = (typeof CHRISTMAS_GIFT_TIERS)[number];

export type ChristmasGiftPackTier = 'falaise' | 'sommet';

export interface ChristmasGiftRewards {
  money: number;
  packs: Record<ChristmasGiftPackTier, number>;
  tickets: Record<ChristmasGiftPackTier, number>;
}

export interface ChristmasGiftDraw {
  tier: ChristmasGiftTierId;
  rewards: ChristmasGiftRewards;
}

export type ChristmasGiftPhase = 'before' | 'open' | 'ended';

export interface ChristmasWindow {
  phase: ChristmasGiftPhase;
  year: number;
  opensAt: Date;
  closesAt: Date;
}

export const CHRISTMAS_GIFT_GRANT_STEPS = ['money', 'falaise-packs', 'sommet-packs', 'falaise-tickets', 'sommet-tickets'] as const;
export type ChristmasGiftGrantStep = (typeof CHRISTMAS_GIFT_GRANT_STEPS)[number];

export interface ChristmasGiftClaim extends ChristmasGiftDraw {
  id: string;
  guildId: string;
  userId: string;
  year: number;
  claimedAt: Date;
  grantedSteps: ChristmasGiftGrantStep[];
  settledAt: Date | null;
  announcedAt: Date | null;
}

export interface ChristmasGiftMessageState {
  channelId: string | null;
  messageId: string | null;
  signature: string | null;
}

export const EMPTY_CHRISTMAS_GIFT_MESSAGE: ChristmasGiftMessageState = { channelId: null, messageId: null, signature: null };
