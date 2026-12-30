import type { RunTicket, RunTickets } from './run-tickets';

interface Settlement<T> {
  userId: string;
  result: Promise<T>;
  settledAt: number;
}

/**
 * Un renvoi de `finish` (réponse perdue sur un réseau mobile) retrouve le verdict déjà rendu au
 * lieu de tomber sur un ticket consommé ; un jugement qui échoue rend le ticket pour le renvoi suivant.
 */
export class RunSettlements<T> {
  private readonly settlements = new Map<string, Settlement<T>>();

  constructor(private readonly tickets: RunTickets, private readonly keepMs: number, private readonly now: () => number = Date.now) {}

  settle(runId: string, userId: string, judge: (ticket: RunTicket) => Promise<T>): Promise<T> | null {
    this.prune();
    const known = this.settlements.get(runId);
    if (known) return known.userId === userId ? known.result : null;

    const ticket = this.tickets.redeem(runId, userId);
    if (!ticket) return null;
    const result = Promise.resolve().then(() => judge(ticket));
    this.settlements.set(runId, { userId, result, settledAt: this.now() });
    result.catch(() => {
      this.settlements.delete(runId);
      this.tickets.reinstate(ticket);
    });
    return result;
  }

  private prune(): void {
    for (const [runId, settlement] of this.settlements) {
      if (this.now() - settlement.settledAt > this.keepMs) this.settlements.delete(runId);
    }
  }
}
