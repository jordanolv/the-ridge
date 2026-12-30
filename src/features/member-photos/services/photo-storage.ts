import { randomUUID } from 'node:crypto';
import { constants, promises as fs } from 'node:fs';
import path from 'node:path';
import type { MemberPhotosStorage } from '../member-photos.types';

export interface StoredPhotoRef {
  userId: string;
  fileId: string;
}

export interface PhotoStorage {
  status(): Promise<MemberPhotosStorage>;
  /** `pseudo` ne sert qu'à nommer le dossier : l'identité reste l'ID Discord qui le suffixe. */
  write(userId: string, pseudo: string | null, data: Buffer): Promise<string>;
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
const MEMBER_FOLDER = /^[a-z0-9-]{1,32}__(\d{17,20})$/;
const STORED_FILE = /^([0-9a-f-]{36})\.jpg$/;
const PARTIAL_FILE = /^\.tmp-[0-9a-f-]{36}$/;
const PSEUDO_MAX_LENGTH = 32;
const PSEUDO_FALLBACK = 'membre';

export const photoRefKey = (ref: StoredPhotoRef) => `${ref.userId}/${ref.fileId}`;

const isSafeRef = (ref: StoredPhotoRef) => SNOWFLAKE.test(ref.userId) && FILE_ID.test(ref.fileId);

/** Pseudo Discord réduit à `[a-z0-9-]` : accents retirés, tout le reste (espaces, `/`, `..`, emojis, contrôles) devient `-`. */
export function folderPseudo(pseudo: string | null | undefined): string {
  const slug = (pseudo ?? '')
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, PSEUDO_MAX_LENGTH)
    .replace(/-+$/g, '');
  return slug || PSEUDO_FALLBACK;
}

export const memberFolderName = (userId: string, pseudo: string | null | undefined) => `${folderPseudo(pseudo)}__${userId}`;

async function makeDirectory(directory: string): Promise<void> {
  await fs.mkdir(directory, { mode: 0o700 }).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'EEXIST') throw error;
  });
}

async function entries(directory: string): Promise<string[]> {
  return fs.readdir(directory).catch(() => []);
}

/**
 * Les photos vivent dans `PHOTOS_DIR/<pseudo>__<ID Discord>/`, monté depuis l'hôte : le dossier racine n'est jamais créé
 * ici. Absent, relatif ou sans droits d'écriture, le dépôt est simplement fermé, sans dossier de repli qui finirait dans
 * l'image Docker. Un membre est retrouvé par le suffixe de son ID, quel que soit le pseudo du moment.
 */
export function diskPhotoStorage(root: string | undefined): PhotoStorage {
  const base = root?.trim() ?? '';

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

  async function foldersOf(userId: string): Promise<string[]> {
    return (await entries(base)).filter(name => MEMBER_FOLDER.exec(name)?.[1] === userId).sort();
  }

  /** Dossier du membre au nom de son pseudo actuel : l'ancien est renommé, jamais dupliqué. */
  async function folderFor(userId: string, pseudo: string | null): Promise<string> {
    const wanted = memberFolderName(userId, pseudo);
    const [current] = await foldersOf(userId);
    if (!current) {
      await makeDirectory(path.join(base, wanted));
      return wanted;
    }
    if (current === wanted) return current;
    return fs.rename(path.join(base, current), path.join(base, wanted)).then(
      () => wanted,
      () => current,
    );
  }

  async function locate(ref: StoredPhotoRef): Promise<string | null> {
    for (const folder of await foldersOf(ref.userId)) {
      const file = path.join(base, folder, `${ref.fileId}.jpg`);
      if (await fs.stat(file).then(stats => stats.isFile(), () => false)) return file;
    }
    return null;
  }

  async function removeIfStale(file: string, olderThan: Date): Promise<boolean> {
    const stats = await fs.stat(file).catch(() => null);
    if (!stats?.isFile() || stats.mtime > olderThan) return false;
    return fs.unlink(file).then(() => true, () => false);
  }

  return {
    status,

    async write(userId, pseudo, data) {
      if ((await status()) !== 'ready' || !SNOWFLAKE.test(userId)) throw new PhotoStorageUnavailableError();
      const fileId = randomUUID();
      for (let attempt = 1; ; attempt += 1) {
        const directory = path.join(base, await folderFor(userId, pseudo));
        const partial = path.join(directory, `.tmp-${fileId}`);
        try {
          await fs.writeFile(partial, data, { mode: 0o600, flag: 'wx' });
          await fs.rename(partial, path.join(directory, `${fileId}.jpg`));
          return fileId;
        } catch (error) {
          await fs.unlink(partial).catch(() => undefined);
          const folderVanished = (error as NodeJS.ErrnoException).code === 'ENOENT';
          if (!folderVanished || attempt >= 2) throw error;
        }
      }
    },

    async read(ref) {
      if (!isSafeRef(ref) || (await status()) !== 'ready') return null;
      const file = await locate(ref);
      return file ? fs.readFile(file).catch(() => null) : null;
    },

    async remove(refs) {
      const safe = refs.filter(isSafeRef);
      for (const ref of safe) {
        const file = await locate(ref);
        if (file) await fs.unlink(file).catch(() => undefined);
      }
      for (const userId of new Set(safe.map(ref => ref.userId))) {
        for (const folder of await foldersOf(userId)) await fs.rmdir(path.join(base, folder)).catch(() => undefined);
      }
    },

    async sweep(referenced, olderThan) {
      if ((await status()) !== 'ready') return 0;
      let removed = 0;
      for (const folder of await entries(base)) {
        const userId = MEMBER_FOLDER.exec(folder)?.[1];
        if (!userId) continue;
        const directory = path.join(base, folder);
        for (const name of await entries(directory)) {
          const stored = STORED_FILE.exec(name);
          const orphan = stored ? !referenced.has(photoRefKey({ userId, fileId: stored[1] })) : PARTIAL_FILE.test(name);
          if (orphan && (await removeIfStale(path.join(directory, name), olderThan))) removed += 1;
        }
        await fs.rmdir(directory).catch(() => undefined);
      }
      return removed;
    },
  };
}
