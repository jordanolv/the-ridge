export type PersistentMessageIds = Array<string | null | undefined>;

export type PersistentMessageSource = (guildId: string) => Promise<PersistentMessageIds>;

export type PersistentMessageSources = Record<string, PersistentMessageSource>;

/** Rejette si une source est illisible : mieux vaut ne rien nettoyer que supprimer un message permanent. */
export async function collectPersistentMessageIds(sources: PersistentMessageSources, guildId: string): Promise<string[]> {
  const ids = await Promise.all(Object.values(sources).map(source => source(guildId)));
  return [...new Set(ids.flat().filter((id): id is string => Boolean(id)))];
}
