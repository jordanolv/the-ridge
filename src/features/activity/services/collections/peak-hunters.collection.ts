import { peakHuntersGateway, type PeakHuntersGateway, type PeakHuntersMountain } from '../../../../shared/peak-hunters';
import type { CollectionMountain } from '../../activity.types';
import { hexColor } from '../hex-color';
import { mountainImagePath } from '../mountain-image';
import type { CollectionProvider } from './collection-provider';

function toCollectionMountain(mountain: PeakHuntersMountain, unlockedAt: Date | null): CollectionMountain {
  return {
    id: mountain.id,
    label: mountain.mountainLabel,
    altitude: mountain.altitude,
    elevation: mountain.elevation,
    countries: mountain.countries,
    flags: mountain.flags,
    rarity: mountain.rarity,
    lat: mountain.lat,
    lng: mountain.lng,
    image: mountainImagePath(mountain.id),
    thumbnail: mountainImagePath(mountain.id, 'thumb'),
    unlockedAt: unlockedAt ? unlockedAt.getTime() : null,
  };
}

export function createPeakHuntersCollection(
  gateway: Pick<PeakHuntersGateway, 'rarities' | 'userCollection'> = peakHuntersGateway,
): CollectionProvider<CollectionMountain> {
  return {
    id: 'peak-hunters',
    label: 'Peak Hunters',
    rarities: () => gateway.rarities().map(({ id, label, color }) => ({ id, label, color: hexColor(color) })),
    async items(userId) {
      const entries = await gateway.userCollection(userId);
      return entries.map(({ mountain, unlockedAt }) => toCollectionMountain(mountain, unlockedAt));
    },
  };
}

export const peakHuntersCollection: CollectionProvider<CollectionMountain> = createPeakHuntersCollection();
