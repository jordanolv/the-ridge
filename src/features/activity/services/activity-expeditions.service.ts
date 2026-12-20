import {
  peakHuntersGateway,
  type MountainRarity,
  type PackOrigin,
  type PeakHuntersCardDraw,
  type PeakHuntersGateway,
} from '../../../shared/peak-hunters';
import type {
  ExpeditionResultCard,
  ExpeditionsSummary,
  ExpeditionTierName,
  ExpeditionTierOdds,
  LaunchExpeditionResult,
} from '../activity.types';
import { batchHighlight, summarizeBatch } from './expedition-batch';
import type { LaunchedExpedition } from './expedition-publication.view';
import { hexColor } from './hex-color';
import { mountainImagePath } from './mountain-image';

const RARITY_DISPLAY_ORDER: MountainRarity[] = ['legendary', 'epic', 'rare', 'common'];

function buildOdds(gateway: PeakHuntersGateway, tier: ExpeditionTierName): ExpeditionTierOdds[] {
  const weights = gateway.rarityOdds(tier);
  const total = Object.values(weights).reduce((sum, w) => sum + w, 0) || 1;
  return RARITY_DISPLAY_ORDER.filter(rarity => weights[rarity] > 0).map(rarity => {
    const meta = gateway.rarityMeta(rarity);
    return {
      rarity,
      label: meta.label,
      color: hexColor(meta.color),
      chance: Math.round((weights[rarity] / total) * 100),
    };
  });
}

function toResultCard(gateway: PeakHuntersGateway, card: PeakHuntersCardDraw): ExpeditionResultCard {
  const rarityMeta = gateway.rarityMeta(card.rarity);
  return {
    id: card.mountain.id,
    label: card.mountain.mountainLabel,
    altitude: card.mountain.altitude,
    countries: card.mountain.countries,
    flags: card.mountain.flags,
    rarity: card.rarity,
    rarityLabel: rarityMeta.label,
    color: hexColor(rarityMeta.color),
    image: mountainImagePath(card.mountain.id),
    isDuplicate: card.isDuplicate,
    fragmentsGained: card.fragmentsGained,
    expeditionsAwarded: card.expeditionsAwarded,
  };
}

export interface ExpeditionLaunchRequest {
  tier: ExpeditionTierName;
  requestId: string;
  count?: number;
  origin?: PackOrigin;
}

export interface DrawnExpedition {
  result: LaunchExpeditionResult;
  expedition: LaunchedExpedition | null;
}

function publishInBackground(publication: () => Promise<unknown>): void {
  void Promise.resolve()
    .then(publication)
    .catch(error => console.error('[Activity] publication de l’expédition :', error));
}

export class ActivityExpeditionsService {
  static async summary(userId: string, gateway: PeakHuntersGateway = peakHuntersGateway): Promise<ExpeditionsSummary> {
    const status = await gateway.expeditionStatus(userId);
    const tiers = gateway.tiers().map(tier => ({
      id: tier.id,
      label: tier.label,
      description: tier.description,
      color: hexColor(tier.color),
      tickets: status.tickets[tier.id],
      opened: status.opened[tier.id],
      odds: buildOdds(gateway, tier.id),
    }));

    const dailyMountain = status.dailyMountain
      ? (() => {
          const {
            mountain,
            date,
            owned,
            rewardClaimed,
            duplicateFragments,
            voiceSecondsToday,
            unlockSecondsRequired,
          } = status.dailyMountain;
          const rarityMeta = gateway.rarityMeta(mountain.rarity);
          return {
            date,
            id: mountain.id,
            label: mountain.mountainLabel,
            altitude: mountain.altitude,
            countries: mountain.countries,
            flags: mountain.flags,
            rarity: mountain.rarity,
            rarityLabel: rarityMeta.label,
            color: hexColor(rarityMeta.color),
            image: mountainImagePath(mountain.id),
            owned,
            rewardClaimed,
            duplicateFragments,
            voiceSecondsToday,
            unlockSecondsRequired,
          };
        })()
      : null;

    const activeRaid = status.activeRaid
      ? (() => {
          const { mountain, currentHp, maxHp, endsAt, participants, userContribution } = status.activeRaid;
          const rarityMeta = gateway.rarityMeta(mountain.rarity);
          return {
            mountainId: mountain.id,
            mountainLabel: mountain.mountainLabel,
            altitude: mountain.altitude,
            rarity: mountain.rarity,
            rarityLabel: rarityMeta.label,
            color: hexColor(rarityMeta.color),
            image: mountainImagePath(mountain.id),
            currentHp,
            maxHp,
            endsAt: endsAt.getTime(),
            participants,
            userContribution,
          };
        })()
      : null;

    return {
      tiers,
      fragments: status.fragments,
      fragmentsPerExpedition: status.fragmentsPerExpedition,
      totalUnlocked: status.totalUnlocked,
      totalMountains: status.totalMountains,
      dailyMountain,
      activeRaid,
    };
  }

  static async launch(
    userId: string,
    request: ExpeditionLaunchRequest,
    gateway: PeakHuntersGateway = peakHuntersGateway,
    publish: (expedition: LaunchedExpedition) => Promise<unknown> = async () => undefined,
  ): Promise<LaunchExpeditionResult> {
    const { result, expedition } = await ActivityExpeditionsService.draw(userId, request, gateway);
    if (expedition) publishInBackground(() => publish(expedition));
    return result;
  }

  /** `expedition` n'est rendu que pour un tirage neuf : une requête rejouée a déjà été publiée. */
  static async draw(
    userId: string,
    { tier, requestId, count = 1, origin = 'activity' }: ExpeditionLaunchRequest,
    gateway: PeakHuntersGateway = peakHuntersGateway,
  ): Promise<DrawnExpedition> {
    const launched = await gateway.launchExpedition(userId, tier, { count, origin, requestId });
    if ('reason' in launched) return { result: { ok: false, reason: launched.reason }, expedition: null };

    const highlight = batchHighlight(launched.cards);
    if (!highlight) return { result: { ok: false, reason: 'draw-failed' }, expedition: null };

    const tierMeta = gateway.tierMeta(launched.tier);
    return {
      result: {
        ok: true,
        replayed: launched.alreadyCommitted,
        tier: launched.tier,
        tierLabel: tierMeta.label,
        tierColor: hexColor(tierMeta.color),
        card: toResultCard(gateway, highlight),
        cards: launched.cards.map(card => toResultCard(gateway, card)),
        batch: summarizeBatch(launched.cards),
        tickets: launched.tickets,
        fragments: launched.fragments,
        fragmentsPerExpedition: gateway.fragmentsPerExpedition(),
        totalUnlocked: launched.totalUnlocked,
        totalMountains: gateway.totalMountains(),
      },
      expedition: launched.alreadyCommitted ? null : { userId, tier: launched.tier, cards: launched.cards },
    };
  }
}
