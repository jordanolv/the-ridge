import { REFUGE_ACTION_KEYS, type RefugeActionKey } from './refuge.types';

export const REFUGE_ACTION_PREFIX = 'refuge:action:';

export const refugeActionButtonId = (key: RefugeActionKey) => `${REFUGE_ACTION_PREFIX}${key}`;

export const isRefugeActionId = (customId: string) => customId.startsWith(REFUGE_ACTION_PREFIX);

export function parseRefugeActionId(customId: string): RefugeActionKey | null {
  if (!isRefugeActionId(customId)) return null;
  const key = customId.slice(REFUGE_ACTION_PREFIX.length);
  return (REFUGE_ACTION_KEYS as readonly string[]).includes(key) ? (key as RefugeActionKey) : null;
}
