import {
  CHRISTMAS_GIFT_GRANT_STEPS,
  type ChristmasGiftClaim,
  type ChristmasGiftGrantStep,
  type ChristmasGiftRewards,
  type ChristmasWindow,
} from '../christmas-gift.types';
import { christmasGiftTier, drawChristmasGift, type RandomSource } from './christmas-gift.rewards';
import { christmasWindow } from './christmas-window';

export type NewChristmasGiftClaim = Omit<ChristmasGiftClaim, 'id' | 'grantedSteps' | 'settledAt' | 'announcedAt'>;

const DELIVERY_LEASE_MS = 60_000;

export interface ChristmasGiftClaimStore {
  /** Insertion conditionnée par l'index unique guildId + userId + year : un seul gagnant même sous double clic. */
  reserve(claim: NewChristmasGiftClaim): Promise<{ created: boolean; claim: ChristmasGiftClaim }>;
  find(guildId: string, userId: string, year: number): Promise<ChristmasGiftClaim | null>;
  /** Bail exclusif de livraison : un seul clic livre, les autres se contentent du résumé. */
  takeDelivery(claimId: string, now: Date, until: Date): Promise<boolean>;
  releaseDelivery(claimId: string): Promise<void>;
  markSettled(claimId: string, at: Date): Promise<void>;
  markStep(claimId: string, step: ChristmasGiftGrantStep): Promise<void>;
  takeAnnouncement(claimId: string, at: Date): Promise<boolean>;
  countForYear(guildId: string, year: number): Promise<number>;
}

export interface ChristmasGiftMember {
  id: string;
  username: string;
}

export interface ChristmasGiftGrants {
  ensureAccount(member: ChristmasGiftMember): Promise<void>;
  /** Chaque crédit écrit son reçu dans la même écriture : rejoué avec le même reçu, il ne verse rien. */
  money(userId: string, amount: number, reason: string, receipt: string): Promise<void>;
  peakHunters(userId: string, receipt: string, rewards: Pick<ChristmasGiftRewards, 'packs' | 'tickets'>): Promise<void>;
}

export interface ChristmasGiftClaimDeps {
  claims: ChristmasGiftClaimStore;
  grants: ChristmasGiftGrants;
  announce: (claim: ChristmasGiftClaim) => Promise<void>;
  onAnnounceError: (error: unknown, claim: ChristmasGiftClaim) => Promise<void>;
  clock?: () => Date;
  random?: RandomSource;
}

export type ChristmasGiftOutcome =
  | { kind: 'too-early'; window: ChristmasWindow }
  | { kind: 'ended'; window: ChristmasWindow; claim: ChristmasGiftClaim | null }
  | { kind: 'opened'; window: ChristmasWindow; claim: ChristmasGiftClaim }
  | { kind: 'already-opened'; window: ChristmasWindow; claim: ChristmasGiftClaim };

export class ChristmasGiftClaimService {
  constructor(private readonly deps: ChristmasGiftClaimDeps) {}

  window(): ChristmasWindow {
    return christmasWindow(this.now());
  }

  openings(guildId: string, year = this.window().year): Promise<number> {
    return this.deps.claims.countForYear(guildId, year);
  }

  async claim(guildId: string, member: ChristmasGiftMember): Promise<ChristmasGiftOutcome> {
    const now = this.now();
    const window = christmasWindow(now);
    if (window.phase === 'before') return { kind: 'too-early', window };

    const existing = await this.deps.claims.find(guildId, member.id, window.year);
    if (window.phase === 'ended') return { kind: 'ended', window, claim: existing && (await this.settle(existing)) };
    if (existing) return { kind: 'already-opened', window, claim: await this.settle(existing) };

    await this.deps.grants.ensureAccount(member);
    const draw = drawChristmasGift(this.deps.random);
    const { created, claim } = await this.deps.claims.reserve({ guildId, userId: member.id, year: window.year, claimedAt: now, ...draw });
    return { kind: created ? 'opened' : 'already-opened', window, claim: await this.settle(claim) };
  }

  private now(): Date {
    return this.deps.clock?.() ?? new Date();
  }

  private async settle(claim: ChristmasGiftClaim): Promise<ChristmasGiftClaim> {
    if (claim.settledAt) {
      await this.announceOnce(claim);
      return claim;
    }
    const now = this.now();
    if (!(await this.deps.claims.takeDelivery(claim.id, now, new Date(now.getTime() + DELIVERY_LEASE_MS)))) return claim;

    try {
      for (const step of CHRISTMAS_GIFT_GRANT_STEPS) {
        if (claim.grantedSteps.includes(step)) continue;
        await this.apply(claim, step);
        await this.deps.claims.markStep(claim.id, step);
      }
    } catch (error) {
      await this.deps.claims.releaseDelivery(claim.id);
      throw error;
    }

    const settledAt = this.now();
    await this.deps.claims.markSettled(claim.id, settledAt);
    const settled = { ...claim, grantedSteps: [...CHRISTMAS_GIFT_GRANT_STEPS], settledAt };
    await this.announceOnce(settled);
    return settled;
  }

  private async apply({ id, userId, year, tier, rewards }: ChristmasGiftClaim, step: ChristmasGiftGrantStep): Promise<void> {
    const receipt = `christmas-gift:${id}`;
    if (step === 'money') {
      if (rewards.money > 0) await this.deps.grants.money(userId, rewards.money, `Cadeau de Noël ${year} — ${christmasGiftTier(tier).label}`, receipt);
      return;
    }
    await this.deps.grants.peakHunters(userId, receipt, { packs: rewards.packs, tickets: rewards.tickets });
  }

  private async announceOnce(claim: ChristmasGiftClaim): Promise<void> {
    if (claim.announcedAt || !(await this.deps.claims.takeAnnouncement(claim.id, this.now()))) return;
    try {
      await this.deps.announce(claim);
    } catch (error) {
      await this.deps.onAnnounceError(error, claim).catch(() => {});
    }
  }
}
