import {
  EXPEDITION_TIER_CHANCES,
  EXPEDITION_TIER_CONFIG,
  FRAGMENTS_PER_EXPEDITION,
  RARITY_CONFIG,
  rollExpeditionTier,
} from '../constants/peak-hunters.constants';
import type { ExpeditionLaunchReceipt, PackOpeningReceiptCard, UnlockedMountain } from '../models/user-mountains.model';
import type { ExpeditionTier, MountainRarity } from '../types/peak-hunters.types';
import type { CardDraw, MountainInfo } from './mountain.service';

export const MAX_EXPEDITION_RECEIPTS = 100;
const MAX_COMMIT_ATTEMPTS = 6;

export interface RolledExpeditionCard {
  mountain: MountainInfo;
  rarity: MountainRarity;
}

export interface ExpeditionCommitSnapshot {
  unlockedMountains?: Pick<UnlockedMountain, 'mountainId'>[];
  fragments?: number;
  expeditionLaunches?: ExpeditionLaunchReceipt[];
}

export interface ExpeditionCommitUserDoc extends ExpeditionCommitSnapshot {
  sentierTickets?: number;
  falaiseTickets?: number;
  sommetTickets?: number;
  sentierOpened?: number;
  falaiseOpened?: number;
  sommetOpened?: number;
}

export interface ExpeditionCommitOps {
  findUser(userId: string): Promise<ExpeditionCommitUserDoc | null>;
  updateUser(filter: Record<string, unknown>, update: Record<string, unknown>): Promise<boolean>;
}

export type CommitExpeditionResult =
  | { ok: true; alreadyCommitted: false; cards: CardDraw[]; receipt: ExpeditionLaunchReceipt | null }
  | { ok: true; alreadyCommitted: true; receipt: ExpeditionLaunchReceipt }
  | { ok: false; reason: 'no-ticket' };

export interface ExpeditionCommitPlan {
  cards: CardDraw[];
  receiptCards: PackOpeningReceiptCard[];
  newUnlocks: { mountainId: string; unlockedAt: Date; rarity: MountainRarity }[];
  preExistingDuplicateIds: string[];
  finalFragments: number;
  bonusTickets: Record<ExpeditionTier, number>;
}

function ticketsOf(doc: ExpeditionCommitUserDoc, tier: ExpeditionTier): number {
  if (tier === 'falaise') return doc.falaiseTickets ?? 0;
  if (tier === 'sommet') return doc.sommetTickets ?? 0;
  return doc.sentierTickets ?? 0;
}

export function planExpeditionCommit(
  snapshot: ExpeditionCommitSnapshot,
  rolled: RolledExpeditionCard[],
  now: Date,
  rollTier: () => ExpeditionTier = () => rollExpeditionTier(EXPEDITION_TIER_CHANCES),
): ExpeditionCommitPlan {
  const existingIds = new Set((snapshot.unlockedMountains ?? []).map(m => m.mountainId));
  const ownedIds = new Set(existingIds);
  const preExistingDuplicates = new Set<string>();
  const newUnlocks: { mountainId: string; unlockedAt: Date; rarity: MountainRarity }[] = [];
  let fragments = snapshot.fragments ?? 0;
  const bonusTickets: Record<ExpeditionTier, number> = { sentier: 0, falaise: 0, sommet: 0 };
  const cards: CardDraw[] = [];

  for (const { mountain, rarity } of rolled) {
    if (!ownedIds.has(mountain.id)) {
      ownedIds.add(mountain.id);
      newUnlocks.push({ mountainId: mountain.id, unlockedAt: now, rarity });
      cards.push({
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

    cards.push({
      mountain,
      rarity,
      isDuplicate: true,
      fragmentsGained: gained,
      expeditionsAwarded: awarded,
      expeditionsSummary: awardedTiers.map(t => EXPEDITION_TIER_CONFIG[t].emoji).join(''),
    });
  }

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

export function buildExpeditionCommitFilter(
  userId: string,
  tier: ExpeditionTier,
  count: number,
  snapshot: ExpeditionCommitSnapshot,
  plan: ExpeditionCommitPlan,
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
    andConditions.push({ 'expeditionLaunches.requestId': { $ne: requestId } });
  }

  return {
    userId,
    [`${tier}Tickets`]: { $gte: count },
    fragments: expectedFragments === 0 ? { $in: [0, null] } : expectedFragments,
    $and: andConditions,
  };
}

export function buildExpeditionCommitUpdate(
  tier: ExpeditionTier,
  count: number,
  plan: ExpeditionCommitPlan,
  receipt: ExpeditionLaunchReceipt | null,
): Record<string, unknown> {
  const ticketDelta: Record<ExpeditionTier, number> = {
    sentier: plan.bonusTickets.sentier,
    falaise: plan.bonusTickets.falaise,
    sommet: plan.bonusTickets.sommet,
  };
  ticketDelta[tier] -= count;

  const inc: Record<string, number> = { [`${tier}Opened`]: count };
  if (ticketDelta.sentier !== 0) inc.sentierTickets = ticketDelta.sentier;
  if (ticketDelta.falaise !== 0) inc.falaiseTickets = ticketDelta.falaise;
  if (ticketDelta.sommet !== 0) inc.sommetTickets = ticketDelta.sommet;

  const push: Record<string, unknown> = {};
  if (plan.newUnlocks.length > 0) {
    push.unlockedMountains = { $each: plan.newUnlocks };
  }
  if (receipt) {
    push.expeditionLaunches = { $each: [receipt], $slice: -MAX_EXPEDITION_RECEIPTS };
  }

  const update: Record<string, unknown> = {
    $inc: inc,
    $set: { fragments: plan.finalFragments },
  };
  if (Object.keys(push).length > 0) update.$push = push;
  return update;
}

function normalizeReceipt(entry: ExpeditionLaunchReceipt): ExpeditionLaunchReceipt {
  return {
    requestId: entry.requestId,
    tier: entry.tier,
    cards: entry.cards.map(({ mountainId, rarity, isDuplicate, fragmentsGained, expeditionsAwarded }) => ({
      mountainId,
      rarity,
      isDuplicate,
      fragmentsGained,
      expeditionsAwarded,
    })),
    launchedAt: new Date(entry.launchedAt),
  };
}

export async function commitExpeditionWith(
  ops: ExpeditionCommitOps,
  params: {
    userId: string;
    tier: ExpeditionTier;
    count: number;
    rolled: RolledExpeditionCard[];
    requestId: string | null;
    now?: () => Date;
    rollTier?: () => ExpeditionTier;
  },
): Promise<CommitExpeditionResult> {
  const { userId, tier, count, rolled, requestId, now = () => new Date(), rollTier } = params;
  if (!Number.isInteger(count) || count < 1 || rolled.length !== count) {
    return { ok: false, reason: 'no-ticket' };
  }

  for (let attempt = 0; attempt < MAX_COMMIT_ATTEMPTS; attempt++) {
    const doc = await ops.findUser(userId);
    if (!doc) return { ok: false, reason: 'no-ticket' };

    if (requestId) {
      const existing = (doc.expeditionLaunches ?? []).find(entry => entry.requestId === requestId);
      if (existing) return { ok: true, alreadyCommitted: true, receipt: normalizeReceipt(existing) };
    }

    if (ticketsOf(doc, tier) < count) return { ok: false, reason: 'no-ticket' };

    const launchedAt = now();
    const plan = planExpeditionCommit(doc, rolled, launchedAt, rollTier);
    const receipt: ExpeditionLaunchReceipt | null = requestId
      ? { requestId, tier, cards: plan.receiptCards, launchedAt }
      : null;

    const filter = buildExpeditionCommitFilter(userId, tier, count, doc, plan, requestId);
    const update = buildExpeditionCommitUpdate(tier, count, plan, receipt);
    if (await ops.updateUser(filter, update)) {
      return { ok: true, alreadyCommitted: false, cards: plan.cards, receipt };
    }
  }

  if (requestId) {
    const latest = await ops.findUser(userId);
    const existing = (latest?.expeditionLaunches ?? []).find(entry => entry.requestId === requestId);
    if (existing) return { ok: true, alreadyCommitted: true, receipt: normalizeReceipt(existing) };
  }

  throw new Error('Conflit concurrent lors du lancement de l’expédition');
}
