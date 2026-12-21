import type { AdminResult } from './admin-parity.types';

export interface AnnounceChannels {
  announceChannelId: string | null;
  scheduleChannelId: string | null;
}

export interface GameChannelsSetup {
  hubChannelId(): Promise<string | null>;
  updateAnnounceChannels(channels: AnnounceChannels): Promise<void>;
  setupForum(options: AnnounceChannels & { forumChannelId: string | null }): Promise<void>;
}

const optionalId = (value: unknown): string | null => (typeof value === 'string' && value ? value : null);

export async function setupGameChannels(setup: GameChannelsSetup, body: Record<string, unknown>): Promise<AdminResult> {
  const channels: AnnounceChannels = {
    announceChannelId: optionalId(body.announceChannelId),
    scheduleChannelId: optionalId(body.scheduleChannelId),
  };
  try {
    if (await setup.hubChannelId()) await setup.updateAnnounceChannels(channels);
    else await setup.setupForum({ ...channels, forumChannelId: optionalId(body.forumChannelId) });
    return { ok: true, data: { ok: true } };
  } catch (err) {
    return { ok: false, status: 500, error: err instanceof Error ? err.message : 'Setup impossible' };
  }
}
