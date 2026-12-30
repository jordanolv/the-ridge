import type { mongo } from 'mongoose';
import { LEGACY_DISCIPLINE } from '../legacy';
import { ROCKET_LEAGUE_ID } from '../modules/rocket-league/rocket-league.module';

export const EDITIONS_COLLECTION = 'kickoff_editions';
export const DISCIPLINE_NUMBER_INDEX = 'discipline_1_number_1';

export interface ArenaMigrationReport {
  editionsTagged: number;
  droppedIndexes: string[];
}

const isGlobalNumberIndex = (key: Record<string, unknown>) => Object.keys(key).length === 1 && key.number === 1;

export async function migrateArenaCollections(db: mongo.Db): Promise<ArenaMigrationReport> {
  const editions = db.collection(EDITIONS_COLLECTION);
  const { modifiedCount } = await editions.updateMany(
    { $or: [{ discipline: { $exists: false } }, { discipline: null }, { discipline: LEGACY_DISCIPLINE }] },
    { $set: { discipline: ROCKET_LEAGUE_ID } },
  );

  const existing = (await db.listCollections({ name: EDITIONS_COLLECTION }).hasNext()) ? await editions.indexes() : [];
  const stale = existing.filter(index => isGlobalNumberIndex(index.key) && index.name).map(index => index.name!);
  for (const name of stale) await editions.dropIndex(name);
  await editions.createIndex({ discipline: 1, number: 1 }, { unique: true, name: DISCIPLINE_NUMBER_INDEX });

  return { editionsTagged: modifiedCount, droppedIndexes: stale };
}
