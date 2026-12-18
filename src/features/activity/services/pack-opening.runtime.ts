import { setTimeout as sleep } from 'node:timers/promises';
import { peakHuntersGateway } from '../../../shared/peak-hunters';
import { ActivityPackOpeningRepository } from '../repositories/activity-pack-opening.repository';
import { newOpeningId, PackOpeningService } from './pack-opening.service';

let service: PackOpeningService | null = null;

export function packOpenings(): PackOpeningService {
  service ??= new PackOpeningService({
    store: ActivityPackOpeningRepository,
    draw: (userId, tier, idempotency) => peakHuntersGateway.openPack(userId, tier, { origin: 'activity', idempotency }),
    findCommitted: (userId, requestId) => peakHuntersGateway.findCommittedPackOpening(userId, requestId),
    now: Date.now,
    sleep: ms => sleep(ms),
    newOpeningId,
  });
  return service;
}
