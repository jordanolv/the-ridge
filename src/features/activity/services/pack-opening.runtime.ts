import { setTimeout as sleep } from 'node:timers/promises';
import { openPack } from '../../peak-hunters/services/pack.service';
import { ActivityPackOpeningRepository } from '../repositories/activity-pack-opening.repository';
import { newOpeningId, PackOpeningService } from './pack-opening.service';

let service: PackOpeningService | null = null;

export function packOpenings(): PackOpeningService {
  service ??= new PackOpeningService({
    store: ActivityPackOpeningRepository,
    draw: (userId, tier) => openPack(userId, tier, 'activity'),
    now: Date.now,
    sleep: ms => sleep(ms),
    newOpeningId,
  });
  return service;
}
