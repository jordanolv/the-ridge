export interface FrameSummary {
  frames: number;
  fps: number;
  averageMs: number;
  p95Ms: number;
  p99Ms: number;
  worstMs: number;
}

export function percentile(values: readonly number[], ratio: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil(clampRatio(ratio) * sorted.length);
  return sorted[Math.max(0, rank - 1)];
}

const clampRatio = (ratio: number) => Math.min(1, Math.max(0, ratio));

export function summarizeFrames(deltasMs: readonly number[]): FrameSummary {
  const frames = deltasMs.length;
  if (frames === 0) return { frames: 0, fps: 0, averageMs: 0, p95Ms: 0, p99Ms: 0, worstMs: 0 };
  const total = deltasMs.reduce((sum, delta) => sum + delta, 0);
  return {
    frames,
    fps: total > 0 ? (frames * 1000) / total : 0,
    averageMs: total / frames,
    p95Ms: percentile(deltasMs, 0.95),
    p99Ms: percentile(deltasMs, 0.99),
    worstMs: Math.max(...deltasMs),
  };
}

export class FrameWindow {
  private readonly deltas: number[] = [];
  private readonly capacity: number;

  constructor(capacity: number) {
    this.capacity = capacity;
  }

  push(deltaMs: number) {
    this.deltas.push(deltaMs);
    if (this.deltas.length > this.capacity) this.deltas.shift();
  }

  clear() {
    this.deltas.length = 0;
  }

  summary(): FrameSummary {
    return summarizeFrames(this.deltas);
  }
}
