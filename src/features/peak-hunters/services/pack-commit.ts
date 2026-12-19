import {
  EXPEDITION_TIER_CHANCES,
  EXPEDITION_TIER_CONFIG,
  FRAGMENTS_PER_EXPEDITION,
  RARITY_CONFIG,
  rollExpeditionTier,
} from '../constants/peak-hunters.constants';
import type { PackOpeningReceipt, PackOpeningReceiptCard, UnlockedMountain } from '../models/user-mountains.model';
import type { ExpeditionTier, MountainRarity } from '../types/peak-hunters.types';
import { withRarestLast } from './card-render';
import type { CardDraw, MountainInfo } from './mountain.service';

export const MAX_PACK_OPENING_RECEIPTS = 100;
const MAX_COMMIT_ATTEMPTS = 6;

export interface RolledPackCard {
  mountain: MountainInfo;
  rarity: MountainRarity;
}

export interface PackCommitSnapshot {
  unlockedMountains?: Pick<UnlockedMountain, 'mountainId'>[];
  fragments?: number;
  packOpenings?: PackOpeningReceipt[];
}

export interface PackCommitUserDoc extends PackCommitSnapshot {
  sentierPacks?: number;
  falaisePacks?: number;
  sommetPacks?: number;
}

export interface PackCommitOps {
  findUser(userId: string): Promise<PackCommitUserDoc | null>;
  updateUser(filter: Record<string, unknown>, update: Record<string, unknown>): Promise<boolean>;
}

export type CommitPackResult =
  | { ok: true; alreadyCommitted: false; cards: CardDraw[]; receipt: PackOpeningReceipt | null }
  | { ok: true; alreadyCommitted: true; receipt: PackOpeningReceipt }
  | { ok: false; reason: 'no-pack' };

export interface PackCommitPlan {
  cards: CardDraw[];
  receiptCards: PackOpeningReceiptCard[];
  newUnlocks: { mountainId: string; unlockedAt: Date; rarity: MountainRarity }[];
  preExistingDuplicateIds: string[];
  finalFragments: number;
  bonusTickets: Record<ExpeditionTier, number>;
}

export function planPackCommit(
  snapshot: PackCommitSnapshot,
  rolled: RolledPackCard[],
  now: Date,
  rollTier: () => ExpeditionTier = () => rollExpeditionTier(EXPEDITION_TIER_CHANCES),
): PackCommitPlan {
  const existingIds = new Set((snapshot.unlockedMountains ?? []).map(m => m.mountainId));
  const ownedIds = new Set(existingIds);
  const preExistingDuplicates = new Set<string>();
  const newUnlocks: { mountainId: string; unlockedAt: Date; rarity: MountainRarity }[] = [];
  let fragments = snapshot.fragments ?? 0;
  const bonusTickets: Record<ExpeditionTier, number> = { sentier: 0, falaise: 0, sommet: 0 };
  const drawn: CardDraw[] = [];

  for (const { mountain, rarity } of rolled) {
    if (!ownedIds.has(mountain.id)) {
      ownedIds.add(mountain.id);
      newUnlocks.push({ mountainId: mountain.id, unlockedAt: now, rarity });
      drawn.push({
        mountain,
        rarity,
        isDuplicate: false,
        fragmentsGained: 0,
        expeditionsAwarded: 0,
        expeditionsSummary: '',
      });
      continue;
    }

    if (existingIds.has(mountain.id)) preExistingDuplicates.add(mountain.id);
    const gained = RARITY_CONFIG[rarity].fragmentsOnDuplicate;
    fragments += gained;
    const awarded = Math.floor(fragments / FRAGMENTS_PER_EXPEDITION);
    fragments %= FRAGMENTS_PER_EXPEDITION;

    const awardedTiers: ExpeditionTier[] = [];
    for (let i = 0; i < awarded; i++) {
      const ticketTier = rollTier();
      awardedTiers.push(ticketTier);
      bonusTickets[ticketTier] += 1;
    }

    drawn.push({
      mountain,
      rarity,
      isDuplicate: true,
      fragmentsGained: gained,
      expeditionsAwarded: awarded,
      expeditionsSummary: awardedTiers.map(t => EXPEDITION_TIER_CONFIG[t].emoji).join(''),
    });
  }

  const cards = withRarestLast(drawn);
  const receiptCards: PackOpeningReceiptCard[] = cards.map(
    ({ mountain, rarity, isDuplicate, fragmentsGained, expeditionsAwarded }) => ({
      mountainId: mountain.id,
      rarity,
      isDuplicate,
      fragmentsGained,
      expeditionsAwarded,
    }),
  );

  return {
    cards,
    receiptCards,
    newUnlocks,
    preExistingDuplicateIds: [...preExistingDuplicates],
    finalFragments: fragments,
    bonusTickets,
  };
}

export function buildPackCommitFilter(
  userId: string,
  tier: ExpeditionTier,
  snapshot: PackCommitSnapshot,
  plan: PackCommitPlan,
  requestId: string | null,
): Record<string, unknown> {
  const expectedFragments = snapshot.fragments ?? 0;
  const unlockedLen = (snapshot.unlockedMountains ?? []).length;
  const andConditions: Record<string, unknown>[] = [
    unlockedLen === 0
      ? { $or: [{ unlockedMountains: { $size: 0 } }, { unlockedMountains: { $exists: false } }] }
      : { unlockedMountains: { $size: unlockedLen } },
  ];

  if (plan.newUnlocks.length > 0) {
    andConditions.push({ 'unlockedMountains.mountainId': { $nin: plan.newUnlocks.map(u => u.mountainId) } });
  }
  if (plan.preExistingDuplicateIds.length > 0) {
    andConditions.push({ 'unlockedMountains.mountainId': { $all: plan.preExistingDuplicateIds } });
  }
  if (requestId !== null) {
    andConditions.push({ 'packOpenings.requestId': { $ne: requestId } });
  }

  return {
    userId,
    [`${tier}Packs`]: { $gte: 1 },
    fragments: expectedFragments === 0 ? { $in: [0, null] } : expectedFragments,
    $and: andConditions,
  };
}

export function buildPackCommitUpdate(
  tier: ExpeditionTier,
  plan: PackCommitPlan,
  receipt: PackOpeningReceipt | null,
): Record<string, unknown> {
  const inc: Record<string, number> = { [`${tier}Packs`]: -1 };
  if (plan.bonusTickets.sentier > 0) inc.sentierTickets = plan.bonusTickets.sentier;
  if (plan.bonusTickets.falaise > 0) inc.falaiseTickets = plan.bonusTickets.falaise;
  if (plan.bonusTickets.sommet > 0) inc.sommetTickets = plan.bonusTickets.sommet;

  const push: Record<string, unknown> = {};
  if (plan.newUnlocks.length > 0) {
    push.unlockedMountains = { $each: plan.newUnlocks };
  }
  if (receipt) {
    push.packOpenings = { $each: [receipt], $slice: -MAX_PACK_OPENING_RECEIPTS };
  }

  const update: Record<string, unknown> = {
    $inc: inc,
    $set: { fragments: plan.finalFragments },
  };
  if (Object.keys(push).length > 0) update.$push = push;
  return update;
}

function normalizeReceipt(entry: PackOpeningReceipt): PackOpeningReceipt {
  return {
    openingId: entry.openingId,
    requestId: entry.requestId,
    tier: entry.tier,
    cards: entry.cards.map(({ mountainId, rarity, isDuplicate, fragmentsGained, expeditionsAwarded }) => ({
      mountainId,
      rarity,
      isDuplicate,
      fragmentsGained,
      expeditionsAwarded,
    })),
    openedAt: new Date(entry.openedAt),
  };
}

export async function commitPackOpeningWith(
  ops: PackCommitOps,
  params: {
    userId: string;
    tier: ExpeditionTier;
    rolled: RolledPackCard[];
    idempotency: { openingId: string; requestId: string } | null;
    now?: () => Date;
    rollTier?: () => ExpeditionTier;
  },
): Promise<CommitPackResult> {
  const { userId, tier, rolled, idempotency, now = () => new Date(), rollTier } = params;

  for (let attempt = 0; attempt < MAX_COMMIT_ATTEMPTS; attempt++) {
    const doc = await ops.findUser(userId);
    if (!doc) return { ok: false, reason: 'no-pack' };

    if (idempotency) {
      const existing = (doc.packOpenings ?? []).find(entry => entry.requestId === idempotency.requestId);
      if (existing) return { ok: true, alreadyCommitted: true, receipt: normalizeReceipt(existing) };
    }

    const owned = tier === 'falaise' ? (doc.falaisePacks ?? 0) : tier === 'sommet' ? (doc.sommetPacks ?? 0) : (doc.sentierPacks ?? 0);
    if (owned < 1) return { ok: false, reason: 'no-pack' };

    const openedAt = now();
    const plan = planPackCommit(doc, rolled, openedAt, rollTier);
    const receipt: PackOpeningReceipt | null = idempotency
      ? { openingId: idempotency.openingId, requestId: idempotency.requestId, tier, cards: plan.receiptCards, openedAt }
      : null;

    const filter = buildPackCommitFilter(userId, tier, doc, plan, idempotency?.requestId ?? null);
    const update = buildPackCommitUpdate(tier, plan, receipt);
    if (await ops.updateUser(filter, update)) {
      return { ok: true, alreadyCommitted: false, cards: plan.cards, receipt };
    }
  }

  if (idempotency) {
    const latest = await ops.findUser(userId);
    const existing = (latest?.packOpenings ?? []).find(entry => entry.requestId === idempotency.requestId);
    if (existing) return { ok: true, alreadyCommitted: true, receipt: normalizeReceipt(existing) };
  }

  throw new Error('Conflit concurrent lors de l’ouverture du pack');
}
