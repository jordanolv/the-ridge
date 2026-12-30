import { UserMountainsRepository } from '../repositories/user-mountains.repository';
import {
  EXPEDITION_TIER_CHANCES,
  EXPEDITION_TIER_CONFIG,
  FRAGMENTS_PER_EXPEDITION,
  PACK_CARDS,
  RARITY_CONFIG,
  rollExpeditionTier,
} from '../constants/peak-hunters.constants';
import type { ExpeditionLaunchReceipt } from '../models/user-mountains.model';
import type { ExpeditionTier, PackOrigin } from '../types/peak-hunters.types';
import { LogService } from '../../../shared/logs/logs.service';
import { rc } from '../../../shared/economy/currency';
import { mintOnce, mintToPlayer } from '../../../shared/economy/wallet';
import { tcgGateway, type TcgPeakHuntersStock } from '../../../shared/tcg';
import { MountainService, type CardDraw } from './mountain.service';
import type { CommitExpeditionResult, RolledExpeditionCard } from './expedition-commit';

export interface ExpeditionAwardResult {
  tiers: ExpeditionTier[];
  summary: string;
}

export interface AwardExpeditionsOptions {
  tier?: ExpeditionTier;
  gameWin?: boolean;
  reason?: string;
  /** Rend le versement rejouable : monnaie et booster portent ce reçu, et une erreur remonte au lieu d'être avalée. */
  receipt?: string;
}

const tcgValue = (stock: TcgPeakHuntersStock) => tcgGateway.peakHuntersValue(stock, PACK_CARDS, FRAGMENTS_PER_EXPEDITION);

async function mintConverted(userId: string, amount: number, reason: string, receipt?: string): Promise<void> {
  if (amount <= 0) return;
  if (receipt) return mintOnce(userId, amount, reason, receipt);
  await mintToPlayer(userId, amount, reason).catch(error => console.error(`[Peak Hunters] versement converti refusé pour ${userId} :`, error));
}

export async function awardExpeditions(userId: string, count: number, options: AwardExpeditionsOptions = {}): Promise<ExpeditionAwardResult> {
  const tiers = Array.from({ length: count }, () => options.tier ?? rollExpeditionTier(EXPEDITION_TIER_CHANCES));
  if (await tcgGateway.peakHuntersRetired()) {
    const tickets: Partial<Record<ExpeditionTier, number>> = {};
    for (const tier of tiers) tickets[tier] = (tickets[tier] ?? 0) + 1;
    const money = tcgValue({ tickets });
    await mintConverted(userId, money, options.reason ?? 'TCG — récompense convertie en monnaie', options.receipt);
    const booster = options.gameWin ? await tcgGateway.rollGameBooster(userId, options.receipt && `${options.receipt}:booster`) : false;
    return { tiers: [], summary: `→ +${money} ${rc()}${booster ? ' · 🎴 +1 booster' : ''}` };
  }
  for (const tier of tiers) await UserMountainsRepository.addExpeditions(userId, 1, tier);
  return { tiers, summary: tiers.map(t => EXPEDITION_TIER_CONFIG[t].emoji).join('') };
}

export interface FragmentGainResult {
  newFragments: number;
  expeditionsAwarded: number;
  tiers: ExpeditionTier[];
  summary: string;
  converted: boolean;
}

export async function addFragmentsAndAward(userId: string, amount: number, receipt?: string): Promise<FragmentGainResult> {
  if (await tcgGateway.peakHuntersRetired()) {
    const money = tcgValue({ fragments: amount });
    await mintConverted(userId, money, 'TCG — participation convertie en monnaie', receipt);
    return { newFragments: 0, expeditionsAwarded: 0, tiers: [], summary: money > 0 ? `+${money} ${rc()}` : '', converted: true };
  }
  const { newFragments, expeditionsToAward } = await UserMountainsRepository.addFragments(userId, amount);
  if (expeditionsToAward <= 0) return { newFragments, expeditionsAwarded: 0, tiers: [], summary: '', converted: false };
  const { tiers, summary } = await awardExpeditions(userId, expeditionsToAward);
  return { newFragments, expeditionsAwarded: expeditionsToAward, tiers, summary, converted: false };
}

export interface ExpeditionStockSnapshot {
  tickets: Record<ExpeditionTier, number>;
  fragments: number;
  totalUnlocked: number;
}

export interface LaunchExpeditionOptions {
  count?: number;
  origin?: PackOrigin;
  requestId?: string;
}

export type ExpeditionLaunchResult =
  | {
      ok: true;
      alreadyCommitted: boolean;
      tier: ExpeditionTier;
      cards: CardDraw[];
      stock: ExpeditionStockSnapshot;
    }
  | { ok: false; reason: 'no-ticket' | 'draw-failed' };

export interface LaunchExpeditionDeps {
  rollCards(tier: ExpeditionTier, count: number): RolledExpeditionCard[];
  commit(
    userId: string,
    tier: ExpeditionTier,
    count: number,
    rolled: RolledExpeditionCard[],
    requestId: string | null,
  ): Promise<CommitExpeditionResult>;
  readStock(userId: string): Promise<ExpeditionStockSnapshot>;
  resolveCard(mountainId: string): ReturnType<typeof MountainService.getById>;
  logLaunch(userId: string, tier: ExpeditionTier, cards: CardDraw[], stock: ExpeditionStockSnapshot): Promise<void>;
}

function receiptToCards(
  receipt: ExpeditionLaunchReceipt,
  resolveCard: LaunchExpeditionDeps['resolveCard'],
): CardDraw[] {
  return receipt.cards.flatMap(card => {
    const mountain = resolveCard(card.mountainId);
    return mountain ? [{ ...card, mountain, expeditionsSummary: '' }] : [];
  });
}

function defaultRollCards(tier: ExpeditionTier, count: number): RolledExpeditionCard[] {
  const rolled: RolledExpeditionCard[] = [];
  for (let i = 0; i < count; i++) {
    const mountain = MountainService.getRandomByTier(tier);
    if (!mountain) return [];
    rolled.push({ mountain, rarity: MountainService.getRarity(mountain) });
  }
  return rolled;
}

async function defaultReadStock(userId: string): Promise<ExpeditionStockSnapshot> {
  const doc = await UserMountainsRepository.getByUserId(userId);
  return {
    tickets: {
      sentier: doc?.sentierTickets ?? 0,
      falaise: doc?.falaiseTickets ?? 0,
      sommet: doc?.sommetTickets ?? 0,
    },
    fragments: doc?.fragments ?? 0,
    totalUnlocked: doc?.unlockedMountains?.length ?? 0,
  };
}

async function defaultLogLaunch(
  userId: string,
  tier: ExpeditionTier,
  cards: CardDraw[],
  stock: ExpeditionStockSnapshot,
): Promise<void> {
  const tierCfg = EXPEDITION_TIER_CONFIG[tier];
  const ticketsText = formatExpeditionsLineText(stock.tickets.sentier, stock.tickets.falaise, stock.tickets.sommet);

  if (cards.length === 1) {
    const [card] = cards;
    const { emoji, label } = RARITY_CONFIG[card.rarity];
    const resultText = card.isDuplicate
      ? `🔁 double +${card.fragmentsGained}🧩${card.expeditionsAwarded > 0 ? ` +${card.expeditionsAwarded}🗺️ ${card.expeditionsSummary}` : ''}`
      : '✅ nouveau';
    await LogService.info(
      `<@${userId}> a lancé une expédition **${tierCfg.label}** ${tierCfg.emoji} · ${emoji} **${card.mountain.mountainLabel}** (${label}) — ${resultText} · ${ticketsText}`,
      { feature: 'Mountain · Expéditions', title: `${tierCfg.emoji} Expédition ${tierCfg.label} lancée` },
    );
    return;
  }

  const totalFragmentsGained = cards.reduce((sum, r) => sum + r.fragmentsGained, 0);
  const newList = cards.filter(r => !r.isDuplicate).map(r => `${RARITY_CONFIG[r.rarity].emoji} ${r.mountain.mountainLabel}`).join(', ') || '—';
  const dupList = cards.filter(r => r.isDuplicate).map(r => `${RARITY_CONFIG[r.rarity].emoji} ${r.mountain.mountainLabel}`).join(', ') || '—';
  await LogService.info(
    `<@${userId}> a lancé **${cards.length} expéditions ${tierCfg.label}** ${tierCfg.emoji} · ${ticketsText}\n✅ ${newList}\n🔁 ${dupList}${totalFragmentsGained > 0 ? `\n🧩 +${totalFragmentsGained} fragments → \`${stock.fragments}/${FRAGMENTS_PER_EXPEDITION}\`` : ''}`,
    { feature: 'Mountain · Expéditions', title: `🗺️ Expéditions ${tierCfg.label} lancées` },
  );
}

const DEFAULT_LAUNCH_DEPS: LaunchExpeditionDeps = {
  rollCards: defaultRollCards,
  commit: (userId, tier, count, rolled, requestId) => UserMountainsRepository.commitExpedition(userId, tier, count, rolled, requestId),
  readStock: defaultReadStock,
  resolveCard: id => MountainService.getById(id),
  logLaunch: defaultLogLaunch,
};

export async function launchExpeditionWith(
  deps: LaunchExpeditionDeps,
  userId: string,
  tier: ExpeditionTier,
  options: LaunchExpeditionOptions = {},
): Promise<ExpeditionLaunchResult> {
  const count = options.count ?? 1;
  if (!Number.isInteger(count) || count < 1) return { ok: false, reason: 'no-ticket' };

  const rolled = deps.rollCards(tier, count);
  if (rolled.length !== count) return { ok: false, reason: 'draw-failed' };

  const committed = await deps.commit(userId, tier, count, rolled, options.requestId ?? null);
  if ('reason' in committed) return { ok: false, reason: committed.reason };

  const stock = await deps.readStock(userId);
  if (!('cards' in committed)) {
    return {
      ok: true,
      alreadyCommitted: true,
      tier: committed.receipt.tier,
      cards: receiptToCards(committed.receipt, deps.resolveCard),
      stock,
    };
  }

  await deps.logLaunch(userId, tier, committed.cards, stock).catch(error =>
    console.error('[Peak Hunters] log lancement expédition impossible :', error),
  );

  return {
    ok: true,
    alreadyCommitted: false,
    tier,
    cards: committed.cards,
    stock,
  };
}

export async function launchExpedition(
  userId: string,
  tier: ExpeditionTier,
  options: LaunchExpeditionOptions = {},
): Promise<ExpeditionLaunchResult> {
  return launchExpeditionWith(DEFAULT_LAUNCH_DEPS, userId, tier, options);
}

/** Ligne avec emotes custom — pour TextDisplay (Components V2) */
export function formatExpeditionsLine(sentier: number, falaise: number, sommet: number): string {
  return [
    `${EXPEDITION_TIER_CONFIG.sentier.emoji} **${sentier}**`,
    `${EXPEDITION_TIER_CONFIG.falaise.emoji} **${falaise}**`,
    `${EXPEDITION_TIER_CONFIG.sommet.emoji} **${sommet}**`,
  ].join('  ');
}

/** Ligne sans emotes custom — pour footer d'embed */
export function formatExpeditionsLineText(sentier: number, falaise: number, sommet: number): string {
  return [
    `${EXPEDITION_TIER_CONFIG.sentier.label}: ${sentier}`,
    `${EXPEDITION_TIER_CONFIG.falaise.label}: ${falaise}`,
    `${EXPEDITION_TIER_CONFIG.sommet.label}: ${sommet}`,
  ].join('  ·  ');
}
