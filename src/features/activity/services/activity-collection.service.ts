import type { ActivityUser, CollectionMountain, CollectionOwner, CollectionSummary } from '../activity.types';
import type { CollectionProvider } from './collections/collection-provider';

const SNOWFLAKE = /^\d{17,20}$/;

export interface CollectionMembers {
  /** Un membre du serveur (pas un bot), ou `null`. */
  find(userId: string): Promise<ActivityUser | null>;
}

export interface ActivityCollectionDeps {
  provider: CollectionProvider<CollectionMountain>;
  members: CollectionMembers;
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

    const unavailable: ResolvedOwner = { ...own, notice: 'member-unavailable' };
    if (typeof requestedId !== 'string' || !SNOWFLAKE.test(requestedId)) return unavailable;

    const [viewerMember, member] = await Promise.all([this.deps.members.find(viewer.id), this.deps.members.find(requestedId)]).catch(() => [null, null]);
    if (!viewerMember || !member) return unavailable;
    return { owner: { id: member.id, displayName: member.displayName, self: false }, notice: null };
  }
}
