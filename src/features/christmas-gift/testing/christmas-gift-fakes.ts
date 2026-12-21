import type { ContainerBuilder } from 'discord.js';
import type { PanelMessages } from '../../../shared/discord/panel-messages';
import { EMPTY_CHRISTMAS_GIFT_MESSAGE, type ChristmasGiftClaim, type ChristmasGiftMessageState, type ChristmasGiftPackTier } from '../christmas-gift.types';
import type { ChristmasGiftClaimStore, ChristmasGiftGrants, ChristmasGiftMember, NewChristmasGiftClaim } from '../services/christmas-gift-claim.service';
import type { ChristmasGiftMessageStore } from '../services/christmas-gift-message.service';

const tick = () => new Promise(resolve => setImmediate(resolve));

export class MemoryChristmasGiftClaims implements ChristmasGiftClaimStore {
  readonly claims = new Map<string, ChristmasGiftClaim>();
  private readonly leases = new Map<string, Date>();
  private ids = 0;

  private key(guildId: string, userId: string, year: number) {
    return `${guildId}:${userId}:${year}`;
  }

  private byId(claimId: string) {
    return [...this.claims.values()].find(claim => claim.id === claimId);
  }

  async reserve(claim: NewChristmasGiftClaim) {
    await tick();
    const key = this.key(claim.guildId, claim.userId, claim.year);
    const existing = this.claims.get(key);
    if (existing) return { created: false, claim: structuredClone(existing) };
    const created: ChristmasGiftClaim = { ...structuredClone(claim), id: `claim-${++this.ids}`, grantedSteps: [], settledAt: null, announcedAt: null };
    this.claims.set(key, created);
    return { created: true, claim: structuredClone(created) };
  }

  async find(guildId: string, userId: string, year: number) {
    await tick();
    const claim = this.claims.get(this.key(guildId, userId, year));
    return claim ? structuredClone(claim) : null;
  }

  async takeDelivery(claimId: string, now: Date, until: Date) {
    await tick();
    const claim = this.byId(claimId);
    const lease = this.leases.get(claimId);
    if (!claim || claim.settledAt || (lease && lease > now)) return false;
    this.leases.set(claimId, until);
    return true;
  }

  async releaseDelivery(claimId: string) {
    this.leases.delete(claimId);
  }

  async markSettled(claimId: string, at: Date) {
    const claim = this.byId(claimId);
    if (claim) claim.settledAt = at;
    this.leases.delete(claimId);
  }

  async markStep(claimId: string, step: ChristmasGiftClaim['grantedSteps'][number]) {
    await tick();
    const claim = this.byId(claimId);
    if (claim && !claim.grantedSteps.includes(step)) claim.grantedSteps.push(step);
  }

  async takeAnnouncement(claimId: string, at: Date) {
    await tick();
    const claim = this.byId(claimId);
    if (!claim || claim.announcedAt) return false;
    claim.announcedAt = at;
    return true;
  }

  async countForYear(guildId: string, year: number) {
    return [...this.claims.values()].filter(claim => claim.guildId === guildId && claim.year === year).length;
  }
}

export interface Wallet {
  money: number;
  packs: Record<ChristmasGiftPackTier, number>;
  tickets: Record<ChristmasGiftPackTier, number>;
}

export type GrantFailure = 'before-credit' | 'lost-ack';

export class FakeChristmasGiftGrants implements ChristmasGiftGrants {
  readonly wallets = new Map<string, Wallet>();
  readonly accounts = new Set<string>();
  private readonly receipts = new Set<string>();
  failNext: { kind: 'money' | 'peak-hunters'; when: GrantFailure } | null = null;

  wallet(userId: string): Wallet {
    let wallet = this.wallets.get(userId);
    if (!wallet) {
      wallet = { money: 0, packs: { falaise: 0, sommet: 0 }, tickets: { falaise: 0, sommet: 0 } };
      this.wallets.set(userId, wallet);
    }
    return wallet;
  }

  private async credit(kind: 'money' | 'peak-hunters', receipt: string, apply: () => void) {
    await tick();
    const failure = this.failNext?.kind === kind ? this.failNext.when : null;
    if (failure) this.failNext = null;
    if (failure === 'before-credit') throw new Error(`échec ${kind}`);
    const key = `${kind}:${receipt}`;
    if (!this.receipts.has(key)) {
      this.receipts.add(key);
      apply();
    }
    if (failure === 'lost-ack') throw new Error(`acquittement perdu ${kind}`);
  }

  async ensureAccount(member: ChristmasGiftMember) {
    await tick();
    this.accounts.add(member.id);
  }

  money(userId: string, amount: number, _reason: string, receipt: string) {
    return this.credit('money', receipt, () => {
      this.wallet(userId).money += amount;
    });
  }

  peakHunters(userId: string, receipt: string, { packs, tickets }: Pick<Wallet, 'packs' | 'tickets'>) {
    return this.credit('peak-hunters', receipt, () => {
      const wallet = this.wallet(userId);
      for (const tier of ['falaise', 'sommet'] as const) {
        wallet.packs[tier] += packs[tier];
        wallet.tickets[tier] += tickets[tier];
      }
    });
  }
}

export class MemoryChristmasGiftMessages implements ChristmasGiftMessageStore {
  readonly states = new Map<string, ChristmasGiftMessageState>();

  async find(guildId: string) {
    return { ...(this.states.get(guildId) ?? EMPTY_CHRISTMAS_GIFT_MESSAGE) };
  }

  async save(guildId: string, state: ChristmasGiftMessageState) {
    this.states.set(guildId, { ...state });
  }

  async guildsWithMessage() {
    return [...this.states.entries()].filter(([, state]) => state.messageId).map(([guildId]) => guildId);
  }
}

export class FakeGiftChannelMessages implements PanelMessages {
  readonly messages = new Map<string, { channelId: string; body: string }>();
  private ids = 0;

  async post(channelId: string, message: ContainerBuilder) {
    const id = `gift-${++this.ids}`;
    this.messages.set(id, { channelId, body: JSON.stringify(message.toJSON()) });
    return id;
  }

  async edit(channelId: string, messageId: string, message: ContainerBuilder) {
    const current = this.messages.get(messageId);
    if (!current || current.channelId !== channelId) return false;
    current.body = JSON.stringify(message.toJSON());
    return true;
  }

  async delete(_channelId: string, messageId: string) {
    this.messages.delete(messageId);
  }
}
