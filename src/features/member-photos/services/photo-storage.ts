import { randomUUID } from 'node:crypto';
import { constants, promises as fs } from 'node:fs';
import path from 'node:path';
import type { MemberPhotosStorage } from '../member-photos.types';

export interface StoredPhotoRef {
  guildId: string;
  userId: string;
  fileId: string;
}

export interface PhotoStorage {
  status(): Promise<MemberPhotosStorage>;
  write(guildId: string, userId: string, data: Buffer): Promise<string>;
  read(ref: StoredPhotoRef): Promise<Buffer | null>;
  remove(refs: readonly StoredPhotoRef[]): Promise<void>;
  /** Efface les fichiers qu'aucune fiche ne référence plus (crash entre l'écriture et la base, effacement raté). */
  sweep(referenced: ReadonlySet<string>, olderThan: Date): Promise<number>;
}

export class PhotoStorageUnavailableError extends Error {
  constructor() {
    super('Stockage des photos indisponible');
  }
}

const SNOWFLAKE = /^\d{17,20}$/;
const FILE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const STORED_FILE = /^([0-9a-f-]{36})\.jpg$/;
const PARTIAL_FILE = /^\.tmp-[0-9a-f-]{36}$/;

export const photoRefKey = (ref: StoredPhotoRef) => `${ref.guildId}/${ref.userId}/${ref.fileId}`;

const isSafeRef = (ref: StoredPhotoRef) => SNOWFLAKE.test(ref.guildId) && SNOWFLAKE.test(ref.userId) && FILE_ID.test(ref.fileId);

async function makeDirectory(directory: string): Promise<void> {
  await fs.mkdir(directory, { mode: 0o700 }).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'EEXIST') throw error;
  });
}

async function entries(directory: string): Promise<string[]> {
  return fs.readdir(directory).catch(() => []);
}

/**
 * Les photos vivent dans `PHOTOS_DIR`, monté depuis l'hôte : le dossier racine n'est jamais créé ici. Absent, relatif ou
 * sans droits d'écriture, le dépôt est simplement fermé, sans dossier de repli qui finirait dans l'image Docker.
 */
export function diskPhotoStorage(root: string | undefined): PhotoStorage {
  const base = root?.trim() ?? '';

  const fileOf = (ref: StoredPhotoRef) => path.join(base, ref.guildId, ref.userId, `${ref.fileId}.jpg`);

  async function status(): Promise<MemberPhotosStorage> {
    if (!base || !path.isAbsolute(base)) return 'unavailable';
    try {
      if (!(await fs.stat(base)).isDirectory()) return 'unavailable';
      await fs.access(base, constants.R_OK | constants.W_OK | constants.X_OK);
      return 'ready';
    } catch {
      return 'unavailable';
    }
  }

  async function removeIfStale(file: string, olderThan: Date): Promise<boolean> {
    const stats = await fs.stat(file).catch(() => null);
    if (!stats?.isFile() || stats.mtime > olderThan) return false;
    return fs.unlink(file).then(() => true, () => false);
  }

  return {
    status,

    async write(guildId, userId, data) {
      if ((await status()) !== 'ready' || !SNOWFLAKE.test(guildId) || !SNOWFLAKE.test(userId)) throw new PhotoStorageUnavailableError();
      const fileId = randomUUID();
      const directory = path.join(base, guildId, userId);
      await makeDirectory(path.join(base, guildId));
      await makeDirectory(directory);
      const partial = path.join(directory, `.tmp-${fileId}`);
      try {
        await fs.writeFile(partial, data, { mode: 0o600, flag: 'wx' });
        await fs.rename(partial, fileOf({ guildId, userId, fileId }));
      } catch (error) {
        await fs.unlink(partial).catch(() => undefined);
        throw error;
      }
      return fileId;
    },

    async read(ref) {
      if (!isSafeRef(ref) || (await status()) !== 'ready') return null;
      return fs.readFile(fileOf(ref)).catch(() => null);
    },

    async remove(refs) {
      const safe = refs.filter(isSafeRef);
      await Promise.all(safe.map(ref => fs.unlink(fileOf(ref)).catch(() => undefined)));
      const directories = new Set(safe.map(ref => path.join(base, ref.guildId, ref.userId)));
      await Promise.all([...directories].map(directory => fs.rmdir(directory).catch(() => undefined)));
    },

    async sweep(referenced, olderThan) {
      if ((await status()) !== 'ready') return 0;
      let removed = 0;
      for (const guildId of (await entries(base)).filter(name => SNOWFLAKE.test(name))) {
        for (const userId of (await entries(path.join(base, guildId))).filter(name => SNOWFLAKE.test(name))) {
          const directory = path.join(base, guildId, userId);
          for (const name of await entries(directory)) {
            const stored = STORED_FILE.exec(name);
            const orphan = stored ? !referenced.has(photoRefKey({ guildId, userId, fileId: stored[1] })) : PARTIAL_FILE.test(name);
            if (orphan && (await removeIfStale(path.join(directory, name), olderThan))) removed += 1;
          }
          await fs.rmdir(directory).catch(() => undefined);
        }
      }
      return removed;
    },
  };
}
