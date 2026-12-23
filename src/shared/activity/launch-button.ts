export const ACTIVITY_LAUNCH_PREFIX = 'activity:open:';
const CUSTOM_ID_MAX_LENGTH = 100;

export function activityLaunchButtonId(view: string, params: Record<string, string> = {}): string {
  const query = new URLSearchParams(params).toString();
  const customId = `${ACTIVITY_LAUNCH_PREFIX}${view}${query ? `?${query}` : ''}`;
  if (customId.length > CUSTOM_ID_MAX_LENGTH) {
    throw new Error(`customId trop long pour la vue ${view}`);
  }
  return customId;
}
