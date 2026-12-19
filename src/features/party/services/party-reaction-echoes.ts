const ECHO_TTL_MS = 60_000;

/**
 * Discord renvoie un `MessageReactionRemove` quand le bot retire lui-même le 🎉 d'un membre, sans dire
 * qui l'a retiré. Cet écho arrive après coup : traité comme une désinscription, il annulerait une
 * réinscription faite entre-temps. On note donc chaque retrait fait par le bot pour ignorer son écho.
 */
export class ReactionEchoes {
  private readonly pending = new Map<string, number>();

  constructor(private readonly now: () => number = Date.now) {}

  /** À appeler avant le retrait : l'écho peut arriver par la gateway avant la réponse REST. */
  expect(messageId: string, userId: string): () => void {
    const key = `${messageId}:${userId}`;
    this.pending.set(key, this.now() + ECHO_TTL_MS);
    return () => this.pending.delete(key);
  }

  consume(messageId: string, userId: string): boolean {
    const key = `${messageId}:${userId}`;
    const expiresAt = this.pending.get(key);
    this.pending.delete(key);
    return expiresAt !== undefined && expiresAt > this.now();
  }

  /** Le membre a remis un 🎉 : son prochain retrait est le sien, plus celui du bot. */
  forget(messageId: string, userId: string): void {
    this.pending.delete(`${messageId}:${userId}`);
  }
}

export const partyReactionEchoes = new ReactionEchoes();
