import { getOwnerDiscordId } from '../../../shared/config/branding';
import { LogService } from '../../../shared/logs/logs.service';
import { mongoMemberPhotosRepository } from '../repositories/member-photos.repository';
import { memberPhotosService, type MemberPhotosDeps, type MemberPhotosService } from './member-photos.service';
import { sanitizeMemberPhoto } from './photo-image';
import { diskPhotoStorage } from './photo-storage';
import { sweepOrphanPhotos } from './photo-sweep';

const FEATURE = 'member-photos';

export const memberPhotoStorage = () => diskPhotoStorage(process.env.PHOTOS_DIR);

export type MemberPhotosSources = Pick<MemberPhotosDeps, 'displayName'>;

export function createMemberPhotosService(sources: MemberPhotosSources): MemberPhotosService {
  return memberPhotosService({
    ...sources,
    repository: mongoMemberPhotosRepository,
    storage: memberPhotoStorage(),
    sanitize: sanitizeMemberPhoto,
    guildId: () => process.env.GUILD_ID || undefined,
    reviewerId: () => getOwnerDiscordId(),
    log: { info: (message, title) => LogService.info(message, { feature: FEATURE, title }) },
    now: () => new Date(),
  });
}

export const sweepMemberPhotos = () => sweepOrphanPhotos(mongoMemberPhotosRepository, memberPhotoStorage(), new Date());

export async function reportStorageStatus(): Promise<void> {
  if ((await memberPhotoStorage().status()) === 'ready') return;
  console.warn('[Mes photos] PHOTOS_DIR absent ou inaccessible : dépôt des photos fermé (docs/member-photos.md).');
}
