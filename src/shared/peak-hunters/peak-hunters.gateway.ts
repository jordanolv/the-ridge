import {
  EXPEDITION_TIER_CHANCES,
  EXPEDITION_TIER_CONFIG,
  EXPEDITION_TIER_RARITY_WEIGHTS,
  FRAGMENTS_PER_EXPEDITION,
  MOUNTAIN_UNLOCK_SECONDS,
  PACK_CARDS,
  RARITY_CONFIG,
  rollExpeditionTier,
} from '../../features/peak-hunters/constants/peak-hunters.constants';
import { PeakHuntersConfigRepository } from '../../features/peak-hunters/repositories/peak-hunters-config.repository';
import { RaidRepository } from '../../features/peak-hunters/repositories/raid.repository';
import { UserMountainsRepository } from '../../features/peak-hunters/repositories/user-mountains.repository';
import { DailyMountainService } from '../../features/peak-hunters/services/daily-mountain.service';
import { launchExpedition as launchFeatureExpedition } from '../../features/peak-hunters/services/expedition.service';
import { MountainService, type CardDraw, type MountainInfo } from '../../features/peak-hunters/services/mountain.service';
import { renderPackStrip as renderFeaturePackStrip } from '../../features/peak-hunters/services/pack-strip.service';
import { grantPacks as grantFeaturePacks, openPack as openFeaturePack } from '../../features/peak-hunters/services/pack.service';
import { VoiceSessionService } from '../../features/voice/services/voice-session.service';
import type {
  ExpeditionTier,
  MountainRarity,
  PeakHuntersActiveRaid,
  PeakHuntersCardDraw,
  PeakHuntersGateway,
  PeakHuntersMountain,
  PeakHuntersRarityMeta,
  PeakHuntersStock,
  PeakHuntersTierMeta,
} from './peak-hunters.types';
import { mintOnce } from '../economy/wallet';
import { tcgGateway } from '../tcg';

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

function toSharedStock(row: Record<string, number>): PeakHuntersStock {
  return {
    packs: { sentier: row.sentierPacks ?? 0, falaise: row.falaisePacks ?? 0, sommet: row.sommetPacks ?? 0 },
    tickets: { sentier: row.sentierTickets ?? 0, falaise: row.falaiseTickets ?? 0, sommet: row.sommetTickets ?? 0 },
    fragments: row.fragments ?? 0,
    mountains: row.mountains ?? 0,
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

  rarityOdds: tier => ({ ...EXPEDITION_TIER_RARITY_WEIGHTS[tier] }),

  fragmentsPerExpedition: () => FRAGMENTS_PER_EXPEDITION,

  dailyUnlockSeconds: () => MOUNTAIN_UNLOCK_SECONDS,

  totalMountains: () => MountainService.count,

  async collectionRankingPage(page, pageSize, requesterId) {
    const result = await UserMountainsRepository.collectionRankingPage(page, pageSize, requesterId);
    return {
      totalMountains: MountainService.count,
      ...result,
    };
  },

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

  async unlockMountain(userId, mountainId, at) {
    const mountain = MountainService.getById(mountainId);
    if (!mountain) throw new Error(`Montagne inconnue : ${mountainId}`);
    return UserMountainsRepository.unlockOnce(userId, mountainId, MountainService.getRarity(mountain), at);
  },

  async packStock(userId) {
    const doc = await UserMountainsRepository.getByUserId(userId);
    return {
      sentier: doc ? UserMountainsRepository.packsOf(doc, 'sentier') : 0,
      falaise: doc ? UserMountainsRepository.packsOf(doc, 'falaise') : 0,
      sommet: doc ? UserMountainsRepository.packsOf(doc, 'sommet') : 0,
    };
  },

  grantPacks: (userId, tier, quantity) => grantFeaturePacks(userId, tier, quantity),

  rollRewardTier: () => rollExpeditionTier(EXPEDITION_TIER_CHANCES),
  async creditGift(userId, receipt, { packs, tickets }) {
    if (!(await tcgGateway.peakHuntersRetired())) return UserMountainsRepository.creditGift(userId, receipt, packs, tickets);
    if (await UserMountainsRepository.hasGiftReceipt(userId, receipt)) return;
    const money = tcgGateway.peakHuntersValue({ packs, tickets }, PACK_CARDS, FRAGMENTS_PER_EXPEDITION);
    if (money > 0) await mintOnce(userId, money, 'Cadeau Peak Hunters converti en monnaie', `${receipt}:tcg`, 'tcg');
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

  async expeditionStatus(userId) {
    const [doc, daily, raidDoc] = await Promise.all([
      UserMountainsRepository.getByUserId(userId),
      DailyMountainService.getOrLoadTodayMountain(),
      RaidRepository.getActive(),
    ]);

    const unlockedIds = new Set((doc?.unlockedMountains ?? []).map(m => m.mountainId));
    const activeSession = VoiceSessionService.getActiveSessionsSnapshot().find(s => s.userId === userId);
    const voiceSecondsToday = activeSession?.activeSecondsTodayParis ?? 0;

    let activeRaid: PeakHuntersActiveRaid | null = null;
    if (raidDoc) {
      const raidMountain = MountainService.getById(raidDoc.mountainId);
      if (raidMountain) {
        const me = raidDoc.participants.find(p => p.userId === userId);
        activeRaid = {
          mountain: toSharedMountain(raidMountain),
          currentHp: Math.max(0, raidDoc.currentHp),
          maxHp: raidDoc.maxHp,
          endsAt: new Date(raidDoc.endsAt),
          participants: raidDoc.participants.length,
          userContribution: me?.contributedPoints ?? 0,
        };
      }
    }

    return {
      tickets: {
        sentier: doc?.sentierTickets ?? 0,
        falaise: doc?.falaiseTickets ?? 0,
        sommet: doc?.sommetTickets ?? 0,
      },
      opened: {
        sentier: doc?.sentierOpened ?? 0,
        falaise: doc?.falaiseOpened ?? 0,
        sommet: doc?.sommetOpened ?? 0,
      },
      fragments: doc?.fragments ?? 0,
      fragmentsPerExpedition: FRAGMENTS_PER_EXPEDITION,
      totalUnlocked: unlockedIds.size,
      totalMountains: MountainService.count,
      dailyMountain: daily
        ? (() => {
            const mountain = toSharedMountain(daily.mountain);
            return {
              date: daily.date,
              mountain,
              owned: unlockedIds.has(mountain.id),
              rewardClaimed: DailyMountainService.hasRewardGranted(userId, daily.date),
              duplicateFragments: RARITY_CONFIG[mountain.rarity].fragmentsOnDuplicate,
              voiceSecondsToday,
              unlockSecondsRequired: MOUNTAIN_UNLOCK_SECONDS,
            };
          })()
        : null,
      activeRaid,
    };
  },

  async launchExpedition(userId, tier, options) {
    const launched = await launchFeatureExpedition(userId, tier, options);
    if ('reason' in launched) return { ok: false, reason: launched.reason };
    return {
      ok: true,
      alreadyCommitted: launched.alreadyCommitted,
      tier: launched.tier,
      cards: launched.cards.map(toSharedCardDraw),
      tickets: launched.stock.tickets,
      fragments: launched.stock.fragments,
      totalUnlocked: launched.stock.totalUnlocked,
    };
  },

  renderPackStrip: cards => renderFeaturePackStrip(cards),

  async activityPacksChannelId() {
    return (await PeakHuntersConfigRepository.get())?.activityPacksChannelId ?? null;
  },

  async memberStocks(receipt) {
    const rows = await UserMountainsRepository.conversionCandidates(receipt);
    return rows.map(row => ({
      userId: row.userId,
      ...toSharedStock(row as unknown as Record<string, number>),
      converted: row.converted ? toSharedStock(row.converted as unknown as Record<string, number>) : null,
    }));
  },

  async convertStocksOnce(userId, receipt) {
    const conversion = await UserMountainsRepository.convertStocksOnce(userId, receipt);
    return conversion ? toSharedStock(conversion as unknown as Record<string, number>) : null;
  },
};
