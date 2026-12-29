import { isTcgPlayable, TCG_PH_TIERS, type TcgConfigView, type TcgPlayableContent, type TcgConversionRates, type TcgPeakHuntersTier, type TcgTransitionFailure, type TcgTransitionLine, type TcgTransitionPreview, type TcgTransitionResult } from '../tcg.types';
import type { TcgResult } from './tcg-catalog.service';
import { conversionMoney, fragmentsMoney, type ConvertibleStock } from './tcg-transition.rates';

export interface TcgFrozenStock extends ConvertibleStock {
  mountains: number;
}

export interface TcgMemberStock extends TcgFrozenStock {
  userId: string;
  converted: TcgFrozenStock | null;
}

export interface TcgTransitionDeps {
  config: {
    get(guildId: string): Promise<TcgConfigView>;
    markEnabled(guildId: string, at: Date): Promise<void>;
    markStarted(guildId: string, at: Date): Promise<void>;
  };
  waitForPeakHuntersCutoff(): Promise<void>;
  playable(guildId: string): Promise<TcgPlayableContent>;
  rates(): TcgConversionRates;
  stocks: {
    list(receipt: string): Promise<TcgMemberStock[]>;
    convertOnce(userId: string, receipt: string): Promise<TcgFrozenStock | null>;
  };
  mintOnce(userId: string, amount: number, reason: string, receipt: string): Promise<void>;
  creditTransitionBooster(guildId: string, userId: string, receipt: string): Promise<void>;
  log(result: TcgTransitionResult): Promise<void>;
  now(): Date;
}

export const tcgTransitionReceipt = (guildId: string): string => `tcg-transition:${guildId}`;

export const TCG_TRANSITION_REASON = 'Bascule Peak Hunters → TCG : conversion des packs, expéditions et fragments';

const hasStock = (stock: ConvertibleStock) =>
  stock.fragments > 0 || TCG_PH_TIERS.some(tier => stock.packs[tier] > 0 || stock.tickets[tier] > 0);

const emptyLines = () => Object.fromEntries(TCG_PH_TIERS.map(tier => [tier, { count: 0, money: 0 }])) as Record<TcgPeakHuntersTier, TcgTransitionLine>;

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

export class TcgTransitionService {
  private readonly running = new Set<string>();

  constructor(private readonly deps: TcgTransitionDeps) {}

  async preview(guildId: string): Promise<TcgTransitionPreview> {
    const [config, playable, members] = await Promise.all([
      this.deps.config.get(guildId),
      this.deps.playable(guildId),
      this.deps.stocks.list(tcgTransitionReceipt(guildId)),
    ]);
    const rates = this.deps.rates();
    const packs = emptyLines();
    const tickets = emptyLines();
    const fragments = { count: 0, money: 0 };
    let membersWithStock = 0;
    let transitionBoosters = 0;
    const settled = members.map(member => member.converted ?? member);
    for (const member of settled) {
      if (hasStock(member)) membersWithStock++;
      if (member.mountains >= 1) transitionBoosters++;
      for (const tier of TCG_PH_TIERS) {
        packs[tier].count += member.packs[tier];
        packs[tier].money += member.packs[tier] * rates.packs[tier];
        tickets[tier].count += member.tickets[tier];
        tickets[tier].money += member.tickets[tier] * rates.tickets[tier];
      }
      fragments.count += member.fragments;
      fragments.money += fragmentsMoney(member.fragments, rates);
    }
    return {
      enabled: config.enabled,
      transitionDoneAt: config.transitionDoneAt,
      rates,
      membersWithStock,
      packs,
      tickets,
      fragments,
      totalMoney: settled.reduce((total, member) => total + conversionMoney(member, rates), 0),
      transitionBoosters,
      prerequisites: { ...playable, ready: isTcgPlayable(playable) },
    };
  }

  async activate(guildId: string): Promise<TcgResult<TcgTransitionResult>> {
    if (this.running.has(guildId)) return { ok: false, status: 409, error: 'La bascule est déjà en cours' };
    this.running.add(guildId);
    try {
      const playable = await this.deps.playable(guildId);
      if (playable.activeSets === 0 || playable.playableCards === 0) {
        return { ok: false, status: 409, error: 'Il faut au moins une série active avec une carte avant d’activer le TCG' };
      }
      if (!isTcgPlayable(playable)) {
        return { ok: false, status: 409, error: 'Il faut au moins un booster standard en vente avant d’activer le TCG : sans lui, les boosters au choix ne s’ouvrent pas' };
      }
      await this.deps.config.markStarted(guildId, this.deps.now());
      await this.deps.waitForPeakHuntersCutoff();
      const receipt = tcgTransitionReceipt(guildId);
      const rates = this.deps.rates();
      const result: TcgTransitionResult = { enabled: false, processed: 0, moneyMinted: 0, boostersCredited: 0, failures: [] };
      for (const { userId } of await this.deps.stocks.list(receipt)) {
        const failure = await this.convertMember(guildId, userId, receipt, rates, result);
        if (failure) result.failures.push(failure);
      }
      if (result.failures.length === 0) {
        const config = await this.deps.config.get(guildId);
        if (!config.enabled) await this.deps.config.markEnabled(guildId, this.deps.now());
        result.enabled = true;
      }
      await this.deps.log(result);
      return { ok: true, data: result };
    } finally {
      this.running.delete(guildId);
    }
  }

  private async convertMember(
    guildId: string,
    userId: string,
    receipt: string,
    rates: TcgConversionRates,
    result: TcgTransitionResult,
  ): Promise<TcgTransitionFailure | null> {
    try {
      const frozen = await this.deps.stocks.convertOnce(userId, receipt);
      if (!frozen) return null;
      const money = conversionMoney(frozen, rates);
      if (money > 0) await this.deps.mintOnce(userId, money, TCG_TRANSITION_REASON, receipt);
      if (frozen.mountains >= 1) await this.deps.creditTransitionBooster(guildId, userId, receipt);
      result.processed++;
      result.moneyMinted += money;
      if (frozen.mountains >= 1) result.boostersCredited++;
      return null;
    } catch (error) {
      return { userId, error: errorText(error) };
    }
  }
}
