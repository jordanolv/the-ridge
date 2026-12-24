import { KeyedQueue } from '../utils/keyed-queue';

export type PersistentMessageIds = Array<string | null | undefined>;

export type PersistentMessageSource = (guildId: string) => Promise<PersistentMessageIds>;

export type PersistentMessageSources = Record<string, PersistentMessageSource>;

/** Rejette si une source est illisible : mieux vaut ne rien nettoyer que supprimer un message permanent. */
export async function collectPersistentMessageIds(sources: PersistentMessageSources, guildId: string): Promise<string[]> {
  const ids = await Promise.all(Object.values(sources).map(source => source(guildId)));
  return [...new Set(ids.flat().filter((id): id is string => Boolean(id)))];
}

const lock = new KeyedQueue();

/**
 * Un message permanent est envoyé avant que son id soit enregistré : un nettoyage qui listerait le salon entre
 * les deux le supprimerait. Publication et nettoyage passent donc l'un après l'autre, dans n'importe quel ordre.
 */
export function withPersistentMessagesLock<T>(task: () => Promise<T>): Promise<T> {
  return lock.run('persistent-messages', task);
}
