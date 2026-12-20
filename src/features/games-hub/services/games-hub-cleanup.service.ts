import { DiscordAPIError, RESTJSONErrorCodes } from 'discord.js';
import { isMissingPermission, UnsupportedPanelChannelError } from '../../../shared/discord/panel-messages';

export interface HubMessage {
  id: string;
  createdTimestamp: number;
  pinned: boolean;
}

export interface HubChannelMessages {
  /** Une page (≤ 100) du plus récent au plus ancien, avant `before` s'il est donné. */
  list(channelId: string, before?: string): Promise<HubMessage[]>;
  bulkDelete(channelId: string, ids: string[]): Promise<void>;
  deleteOne(channelId: string, id: string): Promise<void>;
}

export type CleanupStop = 'missing-permission' | 'channel-unavailable' | 'failed';

export interface CleanupReport {
  scanned: number;
  deleted: number;
  kept: number;
  failed: number;
  stoppedBy: CleanupStop | null;
}

export const BULK_DELETE_MAX = 100;
const PAGE_SIZE = 100;
const MAX_SCANNED = 10_000;
/** Discord refuse la suppression groupée au-delà de 14 jours ; une heure de marge couvre la dérive d'horloge. */
export const BULK_DELETE_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000 - 60 * 60 * 1000;

const codeOf = (error: unknown) => (error instanceof DiscordAPIError ? Number(error.code) : null);
const isUnknownMessage = (error: unknown) => codeOf(error) === RESTJSONErrorCodes.UnknownMessage;
const isChannelUnavailable = (error: unknown) =>
  error instanceof UnsupportedPanelChannelError || codeOf(error) === RESTJSONErrorCodes.UnknownChannel;

function stopReason(error: unknown): CleanupStop | null {
  if (isMissingPermission(error)) return 'missing-permission';
  if (isChannelUnavailable(error)) return 'channel-unavailable';
  return null;
}

function chunks<T>(items: T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));
}

class CleanupStopped extends Error {
  constructor(readonly reason: CleanupStop) {
    super(reason);
  }
}

export class GamesHubCleanupService {
  constructor(
    private readonly messages: HubChannelMessages,
    private readonly onError: (error: unknown) => void = () => {},
  ) {}

  /** Vide le salon sauf les messages protégés (le panneau) et épinglés. Ne lève jamais. */
  async clean(channelId: string, protectedIds: Iterable<string>, now = Date.now()): Promise<CleanupReport> {
    const report: CleanupReport = { scanned: 0, deleted: 0, kept: 0, failed: 0, stoppedBy: null };
    const keep = new Set(protectedIds);
    try {
      const targets = await this.collect(channelId, keep, report);
      const recent = targets.filter(message => now - message.createdTimestamp < BULK_DELETE_MAX_AGE_MS);
      const old = targets.filter(message => now - message.createdTimestamp >= BULK_DELETE_MAX_AGE_MS);
      for (const batch of chunks(recent.map(message => message.id), BULK_DELETE_MAX)) {
        if (batch.length === 1) await this.deleteOne(channelId, batch[0], report);
        else await this.bulkDelete(channelId, batch, report);
      }
      for (const message of old) await this.deleteOne(channelId, message.id, report);
    } catch (error) {
      if (error instanceof CleanupStopped) {
        report.stoppedBy = error.reason;
      } else {
        this.onError(error);
        report.stoppedBy = 'failed';
      }
    }
    return report;
  }

  private async collect(channelId: string, keep: Set<string>, report: CleanupReport): Promise<HubMessage[]> {
    const targets: HubMessage[] = [];
    let before: string | undefined;
    while (report.scanned < MAX_SCANNED) {
      const page = await this.guard(() => this.messages.list(channelId, before));
      report.scanned += page.length;
      for (const message of page) {
        if (keep.has(message.id) || message.pinned) report.kept++;
        else targets.push(message);
      }
      if (page.length < PAGE_SIZE) break;
      before = page[page.length - 1].id;
    }
    return targets;
  }

  private async bulkDelete(channelId: string, ids: string[], report: CleanupReport): Promise<void> {
    try {
      await this.guard(() => this.messages.bulkDelete(channelId, ids));
      report.deleted += ids.length;
    } catch (error) {
      if (error instanceof CleanupStopped) throw error;
      this.onError(error);
      for (const id of ids) await this.deleteOne(channelId, id, report);
    }
  }

  private async deleteOne(channelId: string, id: string, report: CleanupReport): Promise<void> {
    try {
      await this.guard(() => this.messages.deleteOne(channelId, id));
      report.deleted++;
    } catch (error) {
      if (error instanceof CleanupStopped) throw error;
      if (isUnknownMessage(error)) return;
      report.failed++;
      this.onError(error);
    }
  }

  private async guard<T>(task: () => Promise<T>): Promise<T> {
    try {
      return await task();
    } catch (error) {
      const reason = stopReason(error);
      if (reason) throw new CleanupStopped(reason);
      throw error;
    }
  }
}
