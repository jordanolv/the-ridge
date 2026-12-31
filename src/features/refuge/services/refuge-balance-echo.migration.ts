import mongoose from 'mongoose';
import RefugeConfigModel from '../models/refuge-config.model';

export const BALANCE_ECHO_MIGRATION_MARKER = 'refuge-balance-echo-v1';

export interface BalanceEchoMigrationStore {
  isDone(): Promise<boolean>;
  enableBalanceEchoOnOffConfigs(): Promise<number>;
  markDone(modifiedCount: number): Promise<void>;
}

export interface BalanceEchoMigrationResult {
  applied: boolean;
  modifiedCount: number;
}

interface MigrationMarker {
  _id: string;
  appliedAt: Date;
  modifiedCount?: number;
}

const migrations = () => mongoose.connection.db?.collection<MigrationMarker>('migrations');

export const mongoBalanceEchoMigrationStore: BalanceEchoMigrationStore = {
  async isDone() {
    const collection = migrations();
    if (!collection) throw new Error('MongoDB non connectée');
    return (await collection.findOne({ _id: BALANCE_ECHO_MIGRATION_MARKER })) !== null;
  },

  async enableBalanceEchoOnOffConfigs() {
    const result = await RefugeConfigModel.updateMany(
      { 'settings.actions.balance.publicEcho': 'off' },
      { $set: { 'settings.actions.balance.publicEcho': 'always' } },
    );
    return result.modifiedCount;
  },

  async markDone(modifiedCount) {
    const collection = migrations();
    if (!collection) throw new Error('MongoDB non connectée');
    await collection.updateOne(
      { _id: BALANCE_ECHO_MIGRATION_MARKER },
      { $setOnInsert: { appliedAt: new Date(), modifiedCount } },
      { upsert: true },
    );
  },
};

export async function runBalanceEchoMigration(
  store: BalanceEchoMigrationStore = mongoBalanceEchoMigrationStore,
): Promise<BalanceEchoMigrationResult> {
  if (await store.isDone()) return { applied: false, modifiedCount: 0 };
  const modifiedCount = await store.enableBalanceEchoOnOffConfigs();
  await store.markDone(modifiedCount);
  return { applied: true, modifiedCount };
}
