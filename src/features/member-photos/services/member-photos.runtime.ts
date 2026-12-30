import { getOwnerDiscordId } from '../../../shared/config/branding';
import { LogService } from '../../../shared/logs/logs.service';
import { mongoMemberPhotosRepository } from '../repositories/member-photos.repository';
import { memberPhotosService, type MemberPhotosDeps, type MemberPhotosService } from './member-photos.service';
import { describePhotoDiagnostic, type PhotoDiagnostic } from './photo-diagnostics';
import { memberPhotoSanitizer } from './photo-image';
import { diskPhotoStorage } from './photo-storage';
import { sweepOrphanPhotos } from './photo-sweep';

const FEATURE = 'member-photos';

function reportPhotoDiagnostic(diagnostic: PhotoDiagnostic): void {
  const message = describePhotoDiagnostic(diagnostic);
  if (diagnostic.outcome === 'failed') {
    console.error(`[Mes photos] ${message}`);
    void LogService.error(message, { feature: FEATURE, title: 'Décodage d’une photo en échec' });
    return;
  }
  console.warn(`[Mes photos] ${message}`);
  void LogService.warning(message, { feature: FEATURE, title: diagnostic.outcome === 'slow' ? 'Décodage d’une photo lent' : 'Photo refusée' });
}

const sanitizeMemberPhoto = memberPhotoSanitizer({ report: reportPhotoDiagnostic });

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
