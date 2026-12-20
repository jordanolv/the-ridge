import type { ActivityUser, CollectionMountain, CollectionOwner, CollectionSummary } from '../activity.types';
import { findVisibleMember, type ActivityMembers } from './activity-members';
import type { CollectionProvider } from './collections/collection-provider';

export interface ActivityCollectionDeps {
  provider: CollectionProvider<CollectionMountain>;
  members: ActivityMembers;
}

type ResolvedOwner = { owner: CollectionOwner; notice: CollectionSummary['notice'] };

export class ActivityCollectionService {
  constructor(private readonly deps: ActivityCollectionDeps) {}

  async summary(viewer: ActivityUser, requestedId?: unknown): Promise<CollectionSummary> {
    const { owner, notice } = await this.resolveOwner(viewer, requestedId);
    const { provider } = this.deps;
    return {
      collection: { id: provider.id, label: provider.label },
      owner,
      notice,
      rarities: provider.rarities(),
      mountains: await provider.items(owner.id),
    };
  }

  private async resolveOwner(viewer: ActivityUser, requestedId: unknown): Promise<ResolvedOwner> {
    const own: ResolvedOwner = { owner: { id: viewer.id, displayName: viewer.displayName, self: true }, notice: null };
    if (requestedId === undefined || requestedId === '' || requestedId === viewer.id) return own;

    const member = await findVisibleMember(this.deps.members, viewer, requestedId);
    if (!member) return { ...own, notice: 'member-unavailable' };
    return { owner: { id: member.id, displayName: member.displayName, self: false }, notice: null };
  }
}
