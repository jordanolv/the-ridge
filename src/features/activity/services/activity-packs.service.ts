import { getGuildId } from '../../../shared/guild';
import { EXPEDITION_TIER_CONFIG, PACK_CARDS, RARITY_CONFIG } from '../../peak-hunters/constants/peak-hunters.constants';
import { UserMountainsRepository } from '../../peak-hunters/repositories/user-mountains.repository';
import { MountainService, type CardDraw } from '../../peak-hunters/services/mountain.service';
import type { ActivityUser, ExpeditionTierName, OpenPackResult, PackShow, PackTierInfo, ShowCard } from '../activity.types';
import { ActivityLiveService } from './activity-live.service';
import { hexColor } from './hex-color';
import { mountainImagePath } from './mountain-image';
import { packOpenings } from './pack-opening.runtime';
import type { PackOpeningRecord } from './pack-opening.store';
import { openedCards } from './opening-cards';

const TIERS: ExpeditionTierName[] = ['sentier', 'falaise', 'sommet'];

export const isPackTier = (value: unknown): value is ExpeditionTierName => TIERS.includes(value as ExpeditionTierName);

function toShowCard(card: CardDraw): ShowCard {
  const { mountain, rarity } = card;
  return {
    id: mountain.id,
    label: mountain.mountainLabel,
    countries: mountain.countries,
    altitude: MountainService.getAltitude(mountain),
    elevation: Number.parseFloat(mountain.elevation) || 0,
    rarity,
    rarityLabel: RARITY_CONFIG[rarity].label,
    color: hexColor(RARITY_CONFIG[rarity].color),
    image: mountainImagePath(mountain.id),
    lat: mountain.lat ?? null,
    lng: mountain.lng ?? null,
    isDuplicate: card.isDuplicate,
    fragmentsGained: card.fragmentsGained,
    expeditionsAwarded: card.expeditionsAwarded,
  };
}

function showOf(user: ActivityUser, opening: PackOpeningRecord): Omit<PackShow, 'startsAt' | 'speed' | 'paceAnchor'> {
  return {
    id: opening.openingId,
    opener: user,
    tier: opening.tier,
    tierLabel: EXPEDITION_TIER_CONFIG[opening.tier].label,
    tierColor: hexColor(EXPEDITION_TIER_CONFIG[opening.tier].color),
    cards: openedCards(opening).map(toShowCard),
    skippedAt: null,
  };
}

export class ActivityPacksService {
  static async tiers(userId: string): Promise<PackTierInfo[]> {
    const doc = await UserMountainsRepository.getByUserId(userId);
    return TIERS.map(tier => ({
      id: tier,
      label: EXPEDITION_TIER_CONFIG[tier].label,
      description: EXPEDITION_TIER_CONFIG[tier].description,
      color: hexColor(EXPEDITION_TIER_CONFIG[tier].color),
      cards: PACK_CARDS[tier],
      owned: doc ? UserMountainsRepository.packsOf(doc, tier) : 0,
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
