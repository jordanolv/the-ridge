import mongoose from 'mongoose';
import RefugeConfigModel from '../models/refuge-config.model';
import type { PublicEchoMode, RefugeActionKey } from '../refuge.types';

export interface ActionEchoMigrationStore {
  isDone(): Promise<boolean>;
  migrateConfigs(): Promise<number>;
  markDone(modifiedCount: number): Promise<void>;
}

export interface ActionEchoMigrationResult {
  applied: boolean;
  modifiedCount: number;
}

interface MigrationMarker {
  _id: string;
  appliedAt: Date;
  modifiedCount?: number;
}

const migrations = () => mongoose.connection.db?.collection<MigrationMarker>('migrations');

export function mongoActionEchoMigrationStore(
  marker: string,
  action: RefugeActionKey,
  fromMode: PublicEchoMode,
  toMode: PublicEchoMode,
): ActionEchoMigrationStore {
  const field = `settings.actions.${action}.publicEcho`;
  return {
    async isDone() {
      const collection = migrations();
      if (!collection) throw new Error('MongoDB non connectée');
      return (await collection.findOne({ _id: marker })) !== null;
    },

    async migrateConfigs() {
      const result = await RefugeConfigModel.updateMany({ [field]: fromMode }, { $set: { [field]: toMode } });
      return result.modifiedCount;
    },

    async markDone(modifiedCount) {
      const collection = migrations();
      if (!collection) throw new Error('MongoDB non connectée');
      await collection.updateOne(
        { _id: marker },
        { $setOnInsert: { appliedAt: new Date(), modifiedCount } },
        { upsert: true },
      );
    },
  };
}

export async function runActionEchoMigration(store: ActionEchoMigrationStore): Promise<ActionEchoMigrationResult> {
  if (await store.isDone()) return { applied: false, modifiedCount: 0 };
  const modifiedCount = await store.migrateConfigs();
  await store.markDone(modifiedCount);
  return { applied: true, modifiedCount };
}
