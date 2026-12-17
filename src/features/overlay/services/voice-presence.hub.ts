import type { VoicePresence } from '../overlay.types';
import { presenceSignature } from './voice-presence';

type PresenceListener = (presence: VoicePresence) => void;

export class VoicePresenceHub {
  private readonly listeners = new Set<PresenceListener>();
  private lastSignature: string | null = null;
  private pending: NodeJS.Timeout | null = null;

  constructor(
    private readonly read: () => VoicePresence,
    private readonly settleMs = 500,
  ) {}

  get subscriberCount(): number {
    return this.listeners.size;
  }

  current(): VoicePresence {
    return this.read();
  }

  subscribe(listener: PresenceListener): () => void {
    if (this.listeners.size === 0) this.lastSignature = presenceSignature(this.read());
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0 && this.pending) {
        clearTimeout(this.pending);
        this.pending = null;
      }
    };
  }

  changed(): void {
    if (this.listeners.size === 0 || this.pending) return;
    this.pending = setTimeout(() => {
      this.pending = null;
      this.publish();
    }, this.settleMs);
    this.pending.unref();
  }

  private publish(): void {
    const presence = this.read();
    const signature = presenceSignature(presence);
    if (signature === this.lastSignature) return;
    this.lastSignature = signature;
    for (const listener of this.listeners) listener(presence);
  }
}
