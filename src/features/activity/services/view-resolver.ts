export function resolveAvailableView(
  candidates: readonly string[],
  registeredIds: ReadonlySet<string>,
): string | null {
  return candidates.find(id => registeredIds.has(id)) ?? null;
}
