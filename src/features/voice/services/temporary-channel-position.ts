export function temporaryChannelIndex(
  orderedSiblingIds: readonly string[],
  triggerId: string,
  isTemporary: (channelId: string) => boolean,
): number | null {
  const triggerIndex = orderedSiblingIds.indexOf(triggerId);
  if (triggerIndex === -1) return null;

  let index = triggerIndex + 1;
  while (index < orderedSiblingIds.length && isTemporary(orderedSiblingIds[index])) index++;
  return index;
}
