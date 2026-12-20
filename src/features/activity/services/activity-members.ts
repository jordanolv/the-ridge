import type { ActivityUser } from '../activity.types';

const SNOWFLAKE = /^\d{17,20}$/;

export interface ActivityMembers {
  /** Un membre du serveur (pas un bot), ou `null`. */
  find(userId: string): Promise<ActivityUser | null>;
}

export async function findVisibleMember(members: ActivityMembers, viewer: ActivityUser, requestedId: unknown): Promise<ActivityUser | null> {
  if (typeof requestedId !== 'string' || !SNOWFLAKE.test(requestedId)) return null;
  const [viewerMember, member] = await Promise.all([members.find(viewer.id), members.find(requestedId)]).catch(() => [null, null]);
  return viewerMember && member ? member : null;
}
