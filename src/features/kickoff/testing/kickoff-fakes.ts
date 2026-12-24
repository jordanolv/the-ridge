import type { KickoffAnnouncement, KickoffAnnouncer, KickoffAward, KickoffEditionRecord, KickoffPrizeGranter } from '../kickoff.ports';
import { KickoffLifecycleService } from '../services/kickoff-lifecycle.service';
import { KickoffPlayerService } from '../services/kickoff-player.service';
import { MemoryChannelStore, MemoryEditionStore, MemoryPlayerStore, MemorySettingsStore, MemoryViewerStore } from './kickoff-memory-stores';

export { defaultSettings, MemoryChannelStore, MemoryEditionStore, MemoryPlayerStore, MemorySettingsStore, MemoryViewerStore } from './kickoff-memory-stores';

export class RecordingAnnouncer implements KickoffAnnouncer {
  readonly calls: { kind: KickoffAnnouncement; editionId: string; status: string }[] = [];
  async announce(kind: KickoffAnnouncement, edition: KickoffEditionRecord) {
    this.calls.push({ kind, editionId: edition.id, status: edition.status });
  }
}

export class RecordingPrizes implements KickoffPrizeGranter {
  readonly awards: KickoffAward[] = [];
  failNext = false;
  async grant(award: KickoffAward) {
    if (this.failNext) {
      this.failNext = false;
      throw new Error('versement refusé');
    }
    this.awards.push(award);
  }
}

export function kickoffHarness(start = new Date('2026-12-24T10:00:00Z')) {
  let now = start;
  const editions = new MemoryEditionStore();
  const players = new MemoryPlayerStore();
  const viewers = new MemoryViewerStore();
  const settings = new MemorySettingsStore();
  const channels = new MemoryChannelStore();
  const announcer = new RecordingAnnouncer();
  const prizes = new RecordingPrizes();
  const errors: string[] = [];
  const clock = () => now;
  return {
    editions,
    players,
    viewers,
    settings,
    channels,
    announcer,
    prizes,
    errors,
    setNow: (date: Date) => {
      now = date;
    },
    lifecycle: new KickoffLifecycleService({ editions, settings, prizes: [prizes], announcer, now: clock, onError: message => void errors.push(message) }),
    player: new KickoffPlayerService({ editions, players, viewers, now: clock }),
  };
}
