import mongoose from 'mongoose';
import type { BalanceHolder } from '../services/demo-shop-opening';

export const REDENOMINATION_MARKER = 'redenominate-v1';

interface MigrationMarker {
  _id: string;
  appliedAt: Date;
  [field: string]: unknown;
}

interface UserBalanceRow {
  discordId: string;
  profil?: { money?: number };
  mintReceipts?: string[];
}

const migrations = () => mongoose.connection.db?.collection<MigrationMarker>('migrations');

export const RedenominationMarkerRepository = {
  async isPosed(): Promise<boolean> {
    return (await migrations()?.findOne({ _id: REDENOMINATION_MARKER })) != null;
  },

  async positiveBalances(): Promise<BalanceHolder[]> {
    const rows = await mongoose.connection.db
      ?.collection<UserBalanceRow>('users')
      .find({ 'profil.money': { $gt: 0 } }, { projection: { discordId: 1, 'profil.money': 1, mintReceipts: 1 } })
      .toArray();
    return (rows ?? []).map(row => ({ discordId: row.discordId, money: row.profil?.money ?? 0, mintReceipts: row.mintReceipts ?? [] }));
  },

  async poseOnce(details: Record<string, unknown>, now = new Date()): Promise<boolean> {
    const collection = migrations();
    if (!collection) throw new Error('MongoDB non connectée');
    const result = await collection.updateOne(
      { _id: REDENOMINATION_MARKER },
      { $setOnInsert: { ...details, appliedAt: now } },
      { upsert: true },
    );
    return result.upsertedCount === 1;
  },
};
