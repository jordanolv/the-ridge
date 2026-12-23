export class RunClock {
  private startedAt: number | null = null;
  private pausedAt: number | null = null;
  private pausedTotal = 0;
  private stoppedAt: number | null = null;

  constructor(private readonly now: () => number) {}

  start(): void {
    this.reset();
    this.startedAt = this.now();
  }

  reset(): void {
    this.startedAt = null;
    this.pausedAt = null;
    this.pausedTotal = 0;
    this.stoppedAt = null;
  }

  pause(): void {
    if (this.running) this.pausedAt = this.now();
  }

  resume(): void {
    if (this.pausedAt === null || this.stoppedAt !== null) return;
    this.pausedTotal += this.now() - this.pausedAt;
    this.pausedAt = null;
  }

  stop(): number {
    if (this.startedAt !== null && this.stoppedAt === null) {
      this.resume();
      this.stoppedAt = this.now();
    }
    return this.elapsed();
  }

  get running(): boolean {
    return this.startedAt !== null && this.stoppedAt === null && this.pausedAt === null;
  }

  elapsed(): number {
    if (this.startedAt === null) return 0;
    const end = this.stoppedAt ?? this.pausedAt ?? this.now();
    return Math.max(0, end - this.startedAt - this.pausedTotal);
  }
}

export function formatRunTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 10));
  const centis = total % 100;
  const seconds = Math.floor(total / 100) % 60;
  const minutes = Math.floor(total / 6000);
  return `${minutes}:${String(seconds).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
}
