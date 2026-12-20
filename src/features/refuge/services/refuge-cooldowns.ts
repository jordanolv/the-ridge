const IN_FLIGHT = Number.POSITIVE_INFINITY;
const SWEEP_THRESHOLD = 1000;

export interface CooldownLease {
  confirm(): void;
  release(): void;
}

/** La clé est prise avant l'envoi pour qu'un double clic ne publie qu'une fois, puis rendue si l'envoi échoue. */
export class RefugeCooldowns {
  private readonly until = new Map<string, number>();

  constructor(private readonly now: () => number = Date.now) {}

  acquire(key: string, cooldownMs: number): CooldownLease | null {
    const now = this.now();
    if ((this.until.get(key) ?? 0) > now) return null;
    if (this.until.size >= SWEEP_THRESHOLD) this.sweep(now);
    this.until.set(key, IN_FLIGHT);
    return {
      confirm: () => {
        if (cooldownMs > 0) this.until.set(key, this.now() + cooldownMs);
        else this.until.delete(key);
      },
      release: () => this.until.delete(key),
    };
  }

  private sweep(now: number): void {
    for (const [key, until] of this.until) if (until <= now) this.until.delete(key);
  }
}

export const cooldownKey = (guildId: string, userId: string, action: string) => `${guildId}:${userId}:${action}`;
