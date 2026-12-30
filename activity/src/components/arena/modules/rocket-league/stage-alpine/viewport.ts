import { FrameWindow } from './frame-stats.ts';
import type { AlpineQuality } from './quality';

export const MAX_DRAWING_BUFFER = { long: 1280, short: 720 } as const;

export function cappedPixelRatio(width: number, height: number, devicePixelRatio: number, maxPixelRatio: number): number {
  if (width <= 0 || height <= 0) return 1;
  const long = Math.max(width, height);
  const short = Math.min(width, height);
  return Math.min(devicePixelRatio || 1, maxPixelRatio, MAX_DRAWING_BUFFER.long / long, MAX_DRAWING_BUFFER.short / short);
}

export const REFERENCE_ASPECT = 16 / 9;

export function fovForAspect(fov: number, aspect: number): number {
  if (aspect >= REFERENCE_ASPECT) return fov;
  const half = (fov * Math.PI) / 360;
  return Math.min(75, (Math.atan((Math.tan(half) * REFERENCE_ASPECT) / aspect) * 360) / Math.PI);
}

export interface DeviceHints {
  coarsePointer: boolean;
  cores: number | undefined;
  memoryGb: number | undefined;
  softwareRenderer: boolean;
}

export function pickQuality({ coarsePointer, cores, memoryGb, softwareRenderer }: DeviceHints): AlpineQuality {
  if (softwareRenderer || coarsePointer) return 'eco';
  if (cores !== undefined && cores <= 4) return 'eco';
  if (memoryGb !== undefined && memoryGb <= 4) return 'eco';
  return 'haute';
}

const SOFTWARE_RENDERERS = /swiftshader|llvmpipe|softpipe|software|basic render/i;

export function isSoftwareRenderer(name: string | null | undefined): boolean {
  return Boolean(name && SOFTWARE_RENDERERS.test(name));
}

export const GOVERNOR = { frames: 120, p95Ms: 55, averageMs: 40 } as const;

export class QualityGovernor {
  private readonly window = new FrameWindow(GOVERNOR.frames);
  private tripped = false;

  sample(deltaMs: number): boolean {
    if (this.tripped || !(deltaMs > 0) || deltaMs > 1000) return false;
    this.window.push(deltaMs);
    const summary = this.window.summary();
    if (summary.frames < GOVERNOR.frames) return false;
    this.tripped = summary.p95Ms > GOVERNOR.p95Ms || summary.averageMs > GOVERNOR.averageMs;
    return this.tripped;
  }
}
