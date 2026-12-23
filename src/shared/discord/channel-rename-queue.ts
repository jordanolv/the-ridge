export class ChannelRenameRateLimited extends Error {
  constructor(readonly retryAfterMs: number) {
    super(`renommage limité par Discord, réessai dans ${Math.ceil(retryAfterMs / 1000)} s`);
  }
}

export type CancelTimer = () => void;

export interface ChannelRenameQueueDeps {
  rename(channelId: string, name: string): Promise<void>;
  onError?(channelId: string, error: unknown): void;
  minIntervalMs?: number;
  now?: () => number;
  schedule?: (run: () => void, delayMs: number) => CancelTimer;
}

export interface RenameRequest {
  urgent?: boolean;
  current?: string | null;
}

interface PendingRename {
  name: string;
  urgent: boolean;
}

interface ChannelSlot {
  applied: string | null;
  pending: PendingRename | null;
  inFlight: PendingRename | null;
  lastRenameAt: number;
  blockedUntil: number;
  timerAt: number | null;
  cancelTimer: CancelTimer | null;
  settled: Promise<void>;
}

export const DEFAULT_RENAME_INTERVAL_MS = 5 * 60_000;

const defaultSchedule = (run: () => void, delayMs: number): CancelTimer => {
  const timer = setTimeout(run, delayMs);
  timer.unref?.();
  return () => clearTimeout(timer);
};

export class ChannelRenameQueue {
  private readonly slots = new Map<string, ChannelSlot>();
  private readonly minIntervalMs: number;
  private readonly now: () => number;
  private readonly schedule: (run: () => void, delayMs: number) => CancelTimer;

  constructor(private readonly deps: ChannelRenameQueueDeps) {
    this.minIntervalMs = deps.minIntervalMs ?? DEFAULT_RENAME_INTERVAL_MS;
    this.now = deps.now ?? Date.now;
    this.schedule = deps.schedule ?? defaultSchedule;
  }

  request(channelId: string, name: string, { urgent = false, current }: RenameRequest = {}): void {
    const slot = this.slot(channelId);
    if (slot.applied === null && current) slot.applied = current;
    if (name === (slot.inFlight?.name ?? slot.applied)) {
      slot.pending = null;
      this.clearTimer(slot);
      return;
    }
    slot.pending = { name, urgent: urgent || (slot.pending?.urgent ?? false) };
    this.pump(channelId, slot);
  }

  pendingName(channelId: string): string | null {
    return this.slots.get(channelId)?.pending?.name ?? null;
  }

  settled(channelId: string): Promise<void> {
    return this.slots.get(channelId)?.settled ?? Promise.resolve();
  }

  private slot(channelId: string): ChannelSlot {
    let slot = this.slots.get(channelId);
    if (!slot) {
      slot = {
        applied: null,
        pending: null,
        inFlight: null,
        lastRenameAt: Number.NEGATIVE_INFINITY,
        blockedUntil: 0,
        timerAt: null,
        cancelTimer: null,
        settled: Promise.resolve(),
      };
      this.slots.set(channelId, slot);
    }
    return slot;
  }

  private dueAt(slot: ChannelSlot, pending: PendingRename): number {
    return Math.max(slot.blockedUntil, pending.urgent ? 0 : slot.lastRenameAt + this.minIntervalMs);
  }

  private pump(channelId: string, slot: ChannelSlot): void {
    if (slot.pending && slot.pending.name === slot.applied) slot.pending = null;
    if (slot.inFlight || !slot.pending) {
      if (!slot.pending) this.clearTimer(slot);
      return;
    }
    const now = this.now();
    const at = this.dueAt(slot, slot.pending);
    if (at <= now) {
      this.clearTimer(slot);
      this.flush(channelId, slot, slot.pending);
      return;
    }
    if (slot.timerAt !== null && slot.timerAt <= at) return;
    this.clearTimer(slot);
    slot.timerAt = at;
    slot.cancelTimer = this.schedule(() => {
      slot.timerAt = null;
      slot.cancelTimer = null;
      this.pump(channelId, slot);
    }, at - now);
  }

  private flush(channelId: string, slot: ChannelSlot, rename: PendingRename): void {
    slot.pending = null;
    slot.inFlight = rename;
    slot.settled = this.deps
      .rename(channelId, rename.name)
      .then(
        () => {
          slot.applied = rename.name;
          slot.lastRenameAt = this.now();
        },
        error => {
          if (error instanceof ChannelRenameRateLimited) {
            slot.blockedUntil = this.now() + error.retryAfterMs;
            slot.pending = slot.pending
              ? { ...slot.pending, urgent: slot.pending.urgent || rename.urgent }
              : rename;
            return;
          }
          slot.lastRenameAt = this.now();
          this.deps.onError?.(channelId, error);
        },
      )
      .finally(() => {
        slot.inFlight = null;
        this.pump(channelId, slot);
      });
  }

  private clearTimer(slot: ChannelSlot): void {
    slot.cancelTimer?.();
    slot.cancelTimer = null;
    slot.timerAt = null;
  }
}
