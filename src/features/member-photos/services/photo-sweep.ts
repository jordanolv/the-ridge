import type { MemberPhotosRepository } from '../repositories/member-photos.repository';
import { photoRefKey, type PhotoStorage } from './photo-storage';

/** Un envoi écrit son fichier avant sa fiche : on laisse ce délai aux envois en cours avant de traiter un fichier en orphelin. */
const ORPHAN_GRACE_MS = 15 * 60_000;

export async function sweepOrphanPhotos(repository: MemberPhotosRepository, storage: PhotoStorage, now: Date): Promise<number> {
  if ((await storage.status()) !== 'ready') return 0;
  const records = await repository.listAll();
  const referenced = new Set(records.flatMap(record => record.photos.map(photo => photoRefKey({ userId: record.userId, fileId: photo.fileId }))));
  return storage.sweep(referenced, new Date(now.getTime() - ORPHAN_GRACE_MS));
}
