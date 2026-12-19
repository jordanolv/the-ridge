import { EXPEDITION_TIER_CONFIG, PACK_CARDS, RARITY_CONFIG } from '../../features/peak-hunters/constants/peak-hunters.constants';
import { PeakHuntersConfigRepository } from '../../features/peak-hunters/repositories/peak-hunters-config.repository';
import { UserMountainsRepository } from '../../features/peak-hunters/repositories/user-mountains.repository';
import { MountainService, type CardDraw, type MountainInfo } from '../../features/peak-hunters/services/mountain.service';
import { renderPackStrip as renderFeaturePackStrip } from '../../features/peak-hunters/services/pack-strip.service';
import { openPack as openFeaturePack } from '../../features/peak-hunters/services/pack.service';
import type {
  ExpeditionTier,
  MountainRarity,
  PeakHuntersCardDraw,
  PeakHuntersGateway,
  PeakHuntersMountain,
  PeakHuntersRarityMeta,
  PeakHuntersTierMeta,
} from './peak-hunters.types';

const RARITY_ORDER: MountainRarity[] = ['common', 'rare', 'epic', 'legendary'];
const TIER_ORDER: ExpeditionTier[] = ['sentier', 'falaise', 'sommet'];

function toSharedMountain(mountain: MountainInfo): PeakHuntersMountain {
  return {
    id: mountain.id,
    mountainLabel: mountain.mountainLabel,
    altitude: MountainService.getAltitude(mountain),
    elevation: Number.parseFloat(mountain.elevation) || 0,
    countries: mountain.countries,
    flags: mountain.flags,
    image: mountain.image,
    rarity: MountainService.getRarity(mountain),
    lat: mountain.lat ?? null,
    lng: mountain.lng ?? null,
  };
}

function toSharedCardDraw(card: CardDraw): PeakHuntersCardDraw {
  return {
    mountainId: card.mountain.id,
    mountain: toSharedMountain(card.mountain),
    rarity: card.rarity,
    isDuplicate: card.isDuplicate,
    fragmentsGained: card.fragmentsGained,
    expeditionsAwarded: card.expeditionsAwarded,
    expeditionsSummary: card.expeditionsSummary,
  };
}

function toRarityMeta(id: MountainRarity): PeakHuntersRarityMeta {
  const { label, emoji, nameEmoji, color } = RARITY_CONFIG[id];
  return { id, label, emoji, nameEmoji, color };
}

function toTierMeta(id: ExpeditionTier): PeakHuntersTierMeta {
  const { label, emoji, color, description } = EXPEDITION_TIER_CONFIG[id];
  return { id, label, emoji, color, description, cards: PACK_CARDS[id] };
}

export const peakHuntersGateway: PeakHuntersGateway = {
  rarities: () => RARITY_ORDER.map(toRarityMeta),

  rarityMeta: rarity => toRarityMeta(rarity),

  highestRarity: rarities =>
    rarities.reduce<MountainRarity>(
      (best, rarity) => (RARITY_ORDER.indexOf(rarity) > RARITY_ORDER.indexOf(best) ? rarity : best),
      'common',
    ),

  tiers: () => TIER_ORDER.map(toTierMeta),

  tierMeta: tier => toTierMeta(tier),

  mountainById: id => {
    const mountain = MountainService.getById(id);
    return mountain ? toSharedMountain(mountain) : undefined;
  },

  async userCollection(userId) {
    const doc = await UserMountainsRepository.getByUserId(userId);
    const unlocked = new Map((doc?.unlockedMountains ?? []).map(m => [m.mountainId, new Date(m.unlockedAt)]));
    return MountainService.getAll().map(mountain => ({
      mountain: toSharedMountain(mountain),
      unlockedAt: unlocked.get(mountain.id) ?? null,
    }));
  },

  async packStock(userId) {
    const doc = await UserMountainsRepository.getByUserId(userId);
    return {
      sentier: doc ? UserMountainsRepository.packsOf(doc, 'sentier') : 0,
      falaise: doc ? UserMountainsRepository.packsOf(doc, 'falaise') : 0,
      sommet: doc ? UserMountainsRepository.packsOf(doc, 'sommet') : 0,
    };
  },

  async openPack(userId, tier, options) {
    const opened = await openFeaturePack(userId, tier, options);
    if ('reason' in opened) return { ok: false, reason: opened.reason };
    return {
      ok: true,
      cards: opened.cards.map(toSharedCardDraw),
      alreadyCommitted: opened.alreadyCommitted,
    };
  },

  findCommittedPackOpening: (userId, requestId) => UserMountainsRepository.findPackOpeningReceipt(userId, requestId),

  renderPackStrip: cards => renderFeaturePackStrip(cards),

  async activityPacksChannelId() {
    return (await PeakHuntersConfigRepository.get())?.activityPacksChannelId ?? null;
  },
};
