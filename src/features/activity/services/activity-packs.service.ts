import { getGuildId } from '../../../shared/guild';
import { peakHuntersGateway, type PeakHuntersCardDraw } from '../../../shared/peak-hunters';
import type { ActivityUser, ExpeditionTierName, OpenPackResult, PackShow, PackTierInfo, ShowCard } from '../activity.types';
import { ActivityLiveService } from './activity-live.service';
import { hexColor } from './hex-color';
import { mountainImagePath } from './mountain-image';
import { openedCards } from './opening-cards';
import { packOpenings } from './pack-opening.runtime';
import type { PackOpeningRecord } from './pack-opening.store';

const TIERS: ExpeditionTierName[] = ['sentier', 'falaise', 'sommet'];

export const isPackTier = (value: unknown): value is ExpeditionTierName => TIERS.includes(value as ExpeditionTierName);

function toShowCard(card: PeakHuntersCardDraw): ShowCard {
  const { mountain, rarity } = card;
  const meta = peakHuntersGateway.rarityMeta(rarity);
  return {
    id: mountain.id,
    label: mountain.mountainLabel,
    countries: mountain.countries,
    altitude: mountain.altitude,
    elevation: mountain.elevation,
    rarity,
    rarityLabel: meta.label,
    color: hexColor(meta.color),
    image: mountainImagePath(mountain.id),
    lat: mountain.lat,
    lng: mountain.lng,
    isDuplicate: card.isDuplicate,
    fragmentsGained: card.fragmentsGained,
    expeditionsAwarded: card.expeditionsAwarded,
  };
}

function showOf(user: ActivityUser, opening: PackOpeningRecord): Omit<PackShow, 'startsAt' | 'speed' | 'paceAnchor'> {
  const tierMeta = peakHuntersGateway.tierMeta(opening.tier);
  return {
    id: opening.openingId,
    opener: user,
    tier: opening.tier,
    tierLabel: tierMeta.label,
    tierColor: hexColor(tierMeta.color),
    cards: openedCards(opening).map(toShowCard),
    skippedAt: null,
  };
}

export class ActivityPacksService {
  static async tiers(userId: string): Promise<PackTierInfo[]> {
    const stock = await peakHuntersGateway.packStock(userId);
    return peakHuntersGateway.tiers().map(tier => ({
      id: tier.id,
      label: tier.label,
      description: tier.description,
      color: hexColor(tier.color),
      cards: tier.cards,
      owned: stock[tier.id],
    }));
  }

  /**
   * Ouvre le pack une seule fois par `requestId` et le met en scène sur les seuls écrans du joueur.
   * Une demande rejouée retrouve la même ouverture.
   */
  static async open(user: ActivityUser, tier: ExpeditionTierName, requestId: string, instanceId: string | null): Promise<OpenPackResult> {
    const result = await packOpenings().open({ userId: user.id, guildId: getGuildId(), tier, requestId });
    if (result.status === 'busy') return { ok: false, reason: 'busy' };
    if (result.status === 'refused') return { ok: false, reason: result.reason };

    const { opening, replayed } = result;
    const show = showOf(user, opening);
    const scheduled = replayed ? ActivityLiveService.replay(instanceId, show, opening.revealedAt !== null) : ActivityLiveService.schedule(instanceId, show);
    await packOpenings()
      .postponeReveal(opening.openingId, ActivityLiveService.revealBound(instanceId, scheduled))
      .catch(error => console.error(`[Activity] échéance de publication du pack ${opening.openingId} :`, error));
    return { ok: true, show: scheduled, packs: await this.tiers(user.id).catch(() => []) };
  }
}
