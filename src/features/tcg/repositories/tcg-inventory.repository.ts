import TcgUserInventoryModel, { type TcgUserInventoryDoc } from '../models/tcg-user-inventory.model';
import { addOpenedCards, exchangeCards } from '../services/tcg-inventory.math';
import { TCG_OPENING_RECEIPT_RETENTION_MS, type TcgCommitResult, type TcgInventoryCommitter, type TcgOpeningCommit } from '../services/tcg-opening.store';
import { fragmentGain, type TcgFragmentGain, type TcgRecyclePlan } from '../services/tcg-rewards.rules';
import type { TcgRecycleOutcome } from '../services/tcg-rewards.service';
import type { TcgTradeInventory } from '../services/tcg-trade.service';
import { isDuplicateKeyError } from '../../../shared/utils/mongo';

const COMMIT_ATTEMPTS = 8;

type InventoryRow = Partial<TcgUserInventoryDoc> & { _id: unknown };

function pruneOpeningReceipts(id: unknown, now: Date): Promise<unknown> {
  const before = new Date(now.getTime() - TCG_OPENING_RECEIPT_RETENTION_MS);
  return TcgUserInventoryModel.updateOne({ _id: id }, { $pull: { openings: { openedAt: { $lt: before } } } }).catch(error => console.error('[TCG] purge des reçus d’ouverture :', error));
}

export interface TcgInventorySnapshot {
  boosters: { boosterId: string; count: number }[];
  transitionBoosters: number;
  fragments: number;
  cards: { cardId: string; count: number }[];
}

async function ensureInventory(guildId: string, userId: string): Promise<void> {
  await TcgUserInventoryModel.updateOne({ guildId, userId }, { $setOnInsert: { guildId, userId } }, { upsert: true }).catch(error => {
    if (!isDuplicateKeyError(error)) throw error;
  });
}

const revisionFilter = (revision: number | undefined) => (revision === undefined ? { $exists: false } : revision);

function receiptResult(row: InventoryRow, requestId: string): TcgCommitResult | null {
  const receipt = row.openings?.find(opening => opening.requestId === requestId);
  return receipt ? { status: 'committed', isNew: receipt.cards.map(card => card.firstCopy) } : null;
}

function stockGuard(commit: TcgOpeningCommit) {
  return commit.source === 'transition'
    ? { filter: { transitionBoosters: { $gte: 1 } }, inc: { transitionBoosters: -1 }, arrayFilters: undefined }
    : {
        filter: { boosters: { $elemMatch: { boosterId: commit.boosterId, count: { $gte: 1 } } } },
        inc: { 'boosters.$[stock].count': -1 },
        arrayFilters: [{ 'stock.boosterId': commit.boosterId }],
      };
}

const hasStock = (row: InventoryRow, commit: TcgOpeningCommit) =>
  commit.source === 'transition'
    ? (row.transitionBoosters ?? 0) >= 1
    : (row.boosters?.find(stock => stock.boosterId === commit.boosterId)?.count ?? 0) >= 1;

function fragmentStages(amount: number, perBooster: number) {
  return [
    { $set: { fragments: { $add: [{ $ifNull: ['$fragments', 0] }, amount] } } },
    {
      $set: {
        transitionBoosters: { $add: [{ $ifNull: ['$transitionBoosters', 0] }, { $floor: { $divide: ['$fragments', perBooster] } }] },
        fragments: { $mod: ['$fragments', perBooster] },
      },
    },
  ];
}

export const TcgInventoryRepository: TcgInventoryCommitter & {
  creditTransitionBooster(guildId: string, userId: string, receipt: string): Promise<void>;
  creditFreeBoosters(guildId: string, userId: string, count: number, receipt?: string): Promise<boolean>;
  addFragments(guildId: string, userId: string, amount: number, perBooster: number): Promise<TcgFragmentGain>;
  recycleDuplicates(guildId: string, userId: string, plan: (owned: readonly { cardId: string; count: number }[]) => TcgRecyclePlan, perBooster: number): Promise<TcgRecycleOutcome>;
  grantBoostersOnce(guildId: string, userId: string, boosterId: string, quantity: number, receipt: string): Promise<void>;
  creditRewardOnce(guildId: string, userId: string, reward: { fragments: number; boosters: number }, receipt: string, perBooster: number): Promise<boolean>;
  hasReceipt(guildId: string, userId: string, receipt: string): Promise<boolean>;
  snapshot(guildId: string, userId: string): Promise<TcgInventorySnapshot>;
} & TcgTradeInventory = {
  /** Le reçu est écrit dans la même mise à jour que le booster : un rejeu ne crédite rien. */
  async creditTransitionBooster(guildId, userId, receipt) {
    await ensureInventory(guildId, userId);
    await TcgUserInventoryModel.updateOne({ guildId, userId, receipts: { $ne: receipt } }, { $inc: { transitionBoosters: 1 }, $push: { receipts: receipt } });
  },

  async creditFreeBoosters(guildId, userId, count, receipt) {
    await ensureInventory(guildId, userId);
    const result = await TcgUserInventoryModel.updateOne(
      receipt ? { guildId, userId, receipts: { $ne: receipt } } : { guildId, userId },
      receipt ? { $inc: { transitionBoosters: count }, $push: { receipts: receipt } } : { $inc: { transitionBoosters: count } },
    );
    return result.modifiedCount === 1;
  },

  async addFragments(guildId, userId, amount, perBooster) {
    await ensureInventory(guildId, userId);
    const before = await TcgUserInventoryModel.findOneAndUpdate({ guildId, userId }, fragmentStages(amount, perBooster), { new: false }).lean<InventoryRow>();
    return fragmentGain(before?.fragments ?? 0, amount, perBooster);
  },

  async recycleDuplicates(guildId, userId, plan, perBooster) {
    for (let attempt = 0; attempt < COMMIT_ATTEMPTS; attempt++) {
      const row = await TcgUserInventoryModel.findOne({ guildId, userId }).lean<InventoryRow>();
      const recycle = plan(row?.cards ?? []);
      if (!row || recycle.cards === 0) return { cards: 0, fragmentsGained: 0, gain: { fragments: row?.fragments ?? 0, boosters: 0 } };
      const cards = (row.cards ?? []).map(card => ({ cardId: card.cardId, count: card.count - (recycle.spares.get(card.cardId) ?? 0), firstObtainedAt: card.firstObtainedAt }));
      const result = await TcgUserInventoryModel.updateOne({ _id: row._id, revision: revisionFilter(row.revision) }, [
        { $set: { cards: { $literal: cards }, revision: { $add: [{ $ifNull: ['$revision', 0] }, 1] } } },
        ...fragmentStages(recycle.fragments, perBooster),
      ]);
      if (result.matchedCount === 1) return { cards: recycle.cards, fragmentsGained: recycle.fragments, gain: fragmentGain(row.fragments ?? 0, recycle.fragments, perBooster) };
    }
    throw new Error('recyclage TCG en conflit, réessayer');
  },

  async grantBoostersOnce(guildId, userId, boosterId, quantity, receipt) {
    await ensureInventory(guildId, userId);
    await TcgUserInventoryModel.updateOne({ guildId, userId, 'boosters.boosterId': { $ne: boosterId } }, { $push: { boosters: { boosterId, count: 0 } } });
    await TcgUserInventoryModel.updateOne(
      { guildId, userId, receipts: { $ne: receipt } },
      { $inc: { 'boosters.$[stock].count': quantity }, $push: { receipts: receipt } },
      { arrayFilters: [{ 'stock.boosterId': boosterId }] },
    );
  },

  async creditRewardOnce(guildId, userId, { fragments, boosters }, receipt, perBooster) {
    await ensureInventory(guildId, userId);
    const result = await TcgUserInventoryModel.updateOne({ guildId, userId, receipts: { $ne: receipt } }, [
      {
        $set: {
          receipts: { $concatArrays: [{ $ifNull: ['$receipts', []] }, [receipt]] },
          transitionBoosters: { $add: [{ $ifNull: ['$transitionBoosters', 0] }, boosters] },
        },
      },
      ...fragmentStages(fragments, perBooster),
    ]);
    return result.modifiedCount === 1;
  },

  async hasReceipt(guildId, userId, receipt) {
    return (await TcgUserInventoryModel.exists({ guildId, userId, receipts: receipt })) !== null;
  },

  async snapshot(guildId, userId) {
    const row = await TcgUserInventoryModel.findOne({ guildId, userId }, { boosters: 1, transitionBoosters: 1, fragments: 1, cards: 1 }).lean<InventoryRow>();
    return {
      boosters: (row?.boosters ?? []).filter(stock => stock.count > 0).map(({ boosterId, count }) => ({ boosterId, count })),
      transitionBoosters: row?.transitionBoosters ?? 0,
      fragments: row?.fragments ?? 0,
      cards: (row?.cards ?? []).filter(card => card.count > 0).map(({ cardId, count }) => ({ cardId, count })),
    };
  },

  async owned(guildId, userId) {
    const row = await TcgUserInventoryModel.findOne({ guildId, userId }, { cards: 1 }).lean<InventoryRow>();
    return new Map((row?.cards ?? []).filter(card => card.count > 0).map(card => [card.cardId, card.count]));
  },

  async apply(guildId, userId, receipt, remove, add, at) {
    await ensureInventory(guildId, userId);
    for (let attempt = 0; attempt < COMMIT_ATTEMPTS; attempt++) {
      const row = await TcgUserInventoryModel.findOne({ guildId, userId }).lean<InventoryRow>();
      if (!row) throw new Error('inventaire TCG introuvable');
      if (row.receipts?.includes(receipt)) return 'already';
      const cards = exchangeCards(row.cards ?? [], remove, add, at);
      if (!cards) return 'missing';
      const result = await TcgUserInventoryModel.updateOne(
        { _id: row._id, revision: revisionFilter(row.revision), receipts: { $ne: receipt } },
        [
          {
            $set: {
              cards: { $literal: cards },
              revision: { $add: [{ $ifNull: ['$revision', 0] }, 1] },
              receipts: { $concatArrays: [{ $ifNull: ['$receipts', []] }, [receipt]] },
            },
          },
        ],
      );
      if (result.matchedCount === 1) return 'applied';
    }
    throw new Error('échange TCG en conflit, réessayer');
  },

  async commitOpening(commit) {
    const { guildId, userId, requestId } = commit;
    await ensureInventory(guildId, userId);
    for (let attempt = 0; attempt < COMMIT_ATTEMPTS; attempt++) {
      const row = await TcgUserInventoryModel.findOne({ guildId, userId }).lean<InventoryRow>();
      if (!row) throw new Error('inventaire TCG introuvable');
      const already = receiptResult(row, requestId);
      if (already) return already;
      if (!hasStock(row, commit)) return { status: 'no-booster' };

      const { cards, isNew } = addOpenedCards(row.cards ?? [], commit.cardIds, commit.openedAt);
      const guard = stockGuard(commit);
      const receipt = {
        requestId,
        openingId: commit.openingId,
        cards: commit.cardIds.map((cardId, index) => ({ cardId, firstCopy: isNew[index] })),
        openedAt: commit.openedAt,
      };
      const result = await TcgUserInventoryModel.updateOne(
        { _id: row._id, revision: revisionFilter(row.revision), 'openings.requestId': { $ne: requestId }, ...guard.filter },
        {
          $set: { cards },
          $inc: { revision: 1, ...guard.inc },
          $push: { openings: receipt },
        },
        guard.arrayFilters ? { arrayFilters: guard.arrayFilters } : {},
      );
      if (result.matchedCount === 1) {
        await pruneOpeningReceipts(row._id, commit.openedAt);
        return { status: 'committed', isNew };
      }
    }
    throw new Error('ouverture TCG en conflit, réessayer');
  },
};
