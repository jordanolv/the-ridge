import { randomUUID } from 'crypto';

export interface RunTicket {
  runId: string;
  userId: string;
  courseId: string;
  issuedAt: number;
}

/**
 * Une course = un ticket émis au départ, valable une seule fois. Un nouveau départ annule le
 * précédent : un joueur n'a jamais qu'une course ouverte.
 */
export class RunTickets {
  private readonly tickets = new Map<string, RunTicket>();
  private readonly openRunByUser = new Map<string, string>();

  constructor(private readonly ttlMs: number, private readonly now: () => number = Date.now) {}

  issue(userId: string, courseId: string): RunTicket {
    this.prune();
    const previous = this.openRunByUser.get(userId);
    if (previous) this.tickets.delete(previous);

    const ticket = { runId: randomUUID(), userId, courseId, issuedAt: this.now() };
    this.tickets.set(ticket.runId, ticket);
    this.openRunByUser.set(userId, ticket.runId);
    return ticket;
  }

  redeem(runId: string, userId: string): RunTicket | null {
    const ticket = this.tickets.get(runId);
    if (!ticket || ticket.userId !== userId) return null;
    this.tickets.delete(runId);
    this.openRunByUser.delete(userId);
    return this.expired(ticket) ? null : ticket;
  }

  /** Rend un ticket dont le jugement a échoué, sauf si le joueur a relancé une course entre-temps. */
  reinstate(ticket: RunTicket): void {
    if (this.expired(ticket) || this.openRunByUser.has(ticket.userId)) return;
    this.tickets.set(ticket.runId, ticket);
    this.openRunByUser.set(ticket.userId, ticket.runId);
  }

  private expired(ticket: RunTicket): boolean {
    return this.now() - ticket.issuedAt > this.ttlMs;
  }

  private prune(): void {
    for (const ticket of this.tickets.values()) {
      if (!this.expired(ticket)) continue;
      this.tickets.delete(ticket.runId);
      if (this.openRunByUser.get(ticket.userId) === ticket.runId) this.openRunByUser.delete(ticket.userId);
    }
  }
}
