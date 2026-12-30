import type { TcgConfigView, TcgRarity } from '../tcg.types';
import { receiptFraction, tcgWeeklyReceipt, planRecycle, voiceFragments, type TcgFragmentGain, type TcgRecyclePlan } from './tcg-rewards.rules';

export type { TcgFragmentGain } from './tcg-rewards.rules';

export interface TcgRecycleOutcome {
  cards: number;
  fragmentsGained: number;
  gain: TcgFragmentGain;
}

export interface TcgRewardsDeps {
  config(guildId: string): Promise<TcgConfigView>;
  creditFreeBoosters(guildId: string, userId: string, count: number, receipt?: string): Promise<boolean>;
  addFragments(guildId: string, userId: string, amount: number, perBooster: number): Promise<TcgFragmentGain>;
  recycleDuplicates(guildId: string, userId: string, plan: (owned: readonly { cardId: string; count: number }[]) => TcgRecyclePlan, perBooster: number): Promise<TcgRecycleOutcome>;
  ownedRarities(guildId: string, userId: string): Promise<Map<string, TcgRarity>>;
  reservedCards(guildId: string, userId: string): Promise<Map<string, number>>;
  weekKey(now: Date): string;
  random(): number;
  now(): number;
}

export type TcgWeeklyClaim = { ok: true; boosters: number } | { ok: false; reason: 'disabled' | 'off' | 'already' };
export type TcgRecycleResult = ({ ok: true } & TcgRecycleOutcome) | { ok: false; reason: 'disabled' };

export class TcgRewardsService {
  constructor(private readonly deps: TcgRewardsDeps) {}

  async claimWeekly(guildId: string, userId: string): Promise<TcgWeeklyClaim> {
    const config = await this.deps.config(guildId);
    if (!config.enabled) return { ok: false, reason: 'disabled' };
    if (config.weeklyFreeBoosters <= 0) return { ok: false, reason: 'off' };
    const receipt = tcgWeeklyReceipt(this.deps.weekKey(new Date(this.deps.now())));
    const credited = await this.deps.creditFreeBoosters(guildId, userId, config.weeklyFreeBoosters, receipt);
    return credited ? { ok: true, boosters: config.weeklyFreeBoosters } : { ok: false, reason: 'already' };
  }

  async recycle(guildId: string, userId: string, cardIds: readonly string[] | null = null): Promise<TcgRecycleResult> {
    const config = await this.deps.config(guildId);
    if (!config.enabled) return { ok: false, reason: 'disabled' };
    const [rarities, reserved] = await Promise.all([this.deps.ownedRarities(guildId, userId), this.deps.reservedCards(guildId, userId)]);
    const outcome = await this.deps.recycleDuplicates(
      guildId,
      userId,
      owned => planRecycle(owned, cardId => rarities.get(cardId), reserved, config.duplicateFragments, cardIds && new Set(cardIds)),
      config.fragmentsPerBooster,
    );
    return { ok: true, ...outcome };
  }

  async addVoiceFragments(guildId: string, userId: string, activeSeconds: number): Promise<({ earned: number } & TcgFragmentGain) | null> {
    const config = await this.deps.config(guildId);
    if (!config.enabled) return null;
    const earned = voiceFragments(activeSeconds, config.voiceFragmentsPerHour);
    if (earned <= 0) return { earned: 0, fragments: 0, boosters: 0 };
    return { earned, ...(await this.deps.addFragments(guildId, userId, earned, config.fragmentsPerBooster)) };
  }

  /** Avec `receipt`, le tirage dérive du reçu et le booster porte le reçu : une reprise retombe sur le même résultat sans recréditer. */
  async rollGameBooster(guildId: string, userId: string, receipt?: string): Promise<boolean> {
    const config = await this.deps.config(guildId);
    const roll = receipt ? receiptFraction(receipt) : this.deps.random();
    if (!config.enabled || config.gameBoosterChance <= 0 || roll * 100 >= config.gameBoosterChance) return false;
    await this.deps.creditFreeBoosters(guildId, userId, 1, receipt);
    return true;
  }
}
