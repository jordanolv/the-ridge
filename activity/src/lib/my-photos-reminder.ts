import type { MemberPhotosView } from '../../../src/features/member-photos/member-photos.types';
import type { Resource } from './use-resource';

export function needsPhotosReminder(resource: Resource<MemberPhotosView>): boolean {
  if (resource.status !== 'ready') return false;
  const { storage, slots } = resource.data;
  return storage === 'ready' && slots.every(slot => !slot.photo);
}
