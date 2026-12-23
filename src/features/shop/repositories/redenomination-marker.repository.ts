import mongoose from 'mongoose';

export const REDENOMINATION_MARKER = 'redenominate-v1';

interface MigrationMarker {
  _id: string;
  appliedAt: Date;
  [field: string]: unknown;
}

const migrations = () => mongoose.connection.db?.collection<MigrationMarker>('migrations');

export const RedenominationMarkerRepository = {
  async isPosed(): Promise<boolean> {
    return (await migrations()?.findOne({ _id: REDENOMINATION_MARKER })) != null;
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
