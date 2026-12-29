import { rmSync } from 'node:fs';
import type { PhotoSanitizer } from '../services/photo-image';
import { memberPhotosService } from '../services/member-photos.service';
import { diskPhotoStorage } from '../services/photo-storage';
import { memoryMemberPhotosRepository } from './member-photos-fakes';
import { temporaryPhotosRoot } from './photo-samples';

export const TEST_GUILD = '111111111111111111';
export const ALICE = '444444444444444444';
export const BOB = '888888888888888888';
export const JORDAN = '777777777777777777';
export const ADA = '999999999999999999';

/** Laisse passer tout fichier qui commence par « photo », refuse le reste comme le ferait la vraie vérification. */
export const acceptingSanitizer: PhotoSanitizer = async data =>
  data && data.subarray(0, 5).toString() === 'photo'
    ? { ok: true, data: { data, width: 900, height: 1200 } }
    : { ok: false, status: 422, error: 'Photo trop petite' };

export interface HarnessOptions {
  reviewerId?: string;
  root?: string | null;
  sanitize?: PhotoSanitizer;
  pseudos?: Record<string, string>;
}

export function memberPhotosHarness(options: HarnessOptions = {}) {
  const root = options.root === null ? undefined : (options.root ?? temporaryPhotosRoot());
  const repository = memoryMemberPhotosRepository();
  const storage = diskPhotoStorage(root);
  const logs: string[] = [];
  let now = new Date('2026-12-29T12:00:00Z');
  const pseudos: Record<string, string> = { [ALICE]: 'Alice', [BOB]: 'Bob', ...options.pseudos };
  const service = memberPhotosService({
    repository,
    storage,
    sanitize: options.sanitize ?? acceptingSanitizer,
    guildId: () => TEST_GUILD,
    reviewerId: () => ('reviewerId' in options ? options.reviewerId : JORDAN),
    displayName: async userId => pseudos[userId] ?? null,
    log: { info: async message => void logs.push(message) },
    now: () => now,
  });
  return {
    service,
    repository,
    storage,
    root,
    logs,
    pseudos,
    advance: (ms: number) => (now = new Date(now.getTime() + ms)),
    cleanup: () => root && rmSync(root, { recursive: true, force: true }),
  };
}
