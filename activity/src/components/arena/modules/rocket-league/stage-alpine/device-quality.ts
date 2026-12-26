import { webglRendererName } from '../stage/webgl';
import type { AlpineQuality } from './quality';
import { isSoftwareRenderer, pickQuality } from './viewport';

const SLOW_DEVICE_KEY = 'kickoff:replay-quality';

function knownSlow(): boolean {
  try {
    return sessionStorage.getItem(SLOW_DEVICE_KEY) === 'eco';
  } catch {
    return false;
  }
}

export function deviceQuality(): AlpineQuality {
  if (knownSlow()) return 'eco';
  const hints = navigator as Navigator & { deviceMemory?: number };
  return pickQuality({
    coarsePointer: window.matchMedia?.('(pointer: coarse)').matches ?? false,
    cores: hints.hardwareConcurrency || undefined,
    memoryGb: hints.deviceMemory,
    softwareRenderer: isSoftwareRenderer(webglRendererName()),
  });
}

export function rememberSlowDevice() {
  try {
    sessionStorage.setItem(SLOW_DEVICE_KEY, 'eco');
  } catch {
    return;
  }
}
