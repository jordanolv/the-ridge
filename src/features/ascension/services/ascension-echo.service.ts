import type { AscensionRunFinishedEvent } from '../../../shared/ascension/ascension-events';
import {
  DEFAULT_ACTIVITY_ECHO_COOLDOWN_MS,
  RefugeCooldowns,
  createRateLimitedWarner,
  describeEchoRefusal,
  type ActivityEchoTarget,
  type RefugeEchoPublisher,
} from '../../../shared/refuge/activity-echo';
import { DEFAULT_CHARACTER_ID } from '../characters';
import { courseById } from '../game/courses';
import { ascensionRecordPayload, type AscensionRecordAnnouncement } from './ascension-echo.view';

export type AscensionEchoSkipReason = 'not-improved' | 'no-channel' | 'cooldown' | 'channel-unavailable' | 'failed';

export type AscensionEchoOutcome =
  | { status: 'published'; channelId: string; kind: 'server-record' | 'personal-best' }
  | { status: 'skipped'; reason: AscensionEchoSkipReason };

export interface AscensionEchoDeps {
  target(): Promise<ActivityEchoTarget>;
  publisher: RefugeEchoPublisher;
  warn(message: string): Promise<void>;
  cooldownMs?: number;
  now?: () => number;
}

const skipped = (reason: AscensionEchoSkipReason): AscensionEchoOutcome => ({ status: 'skipped', reason });
const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 300);

function toAnnouncement(event: AscensionRunFinishedEvent): AscensionRecordAnnouncement | null {
  if (!event.improved || event.timeMs === undefined) return null;
  const course = courseById(event.courseId);
  return {
    courseId: event.courseId,
    courseName: event.courseName ?? course?.name ?? event.courseId,
    difficulty: event.difficulty ?? course?.difficulty ?? 'moyen',
    userId: event.userId,
    rank: event.rank,
    timeMs: event.timeMs,
    previousBestMs: event.previousBestMs ?? null,
    players: event.players ?? event.rank,
    characterId: event.characterId ?? DEFAULT_CHARACTER_ID,
    serverRecord: Boolean(event.serverRecord),
    previousServerBestMs: event.previousServerBestMs ?? null,
    dethronedUserId: event.dethronedUserId ?? null,
  };
}

export class AscensionEchoService {
  private readonly cooldowns: RefugeCooldowns;
  private readonly warnOnce: (key: string, message: string) => Promise<void>;
  private readonly cooldownMs: number;

  constructor(private readonly deps: AscensionEchoDeps) {
    const now = deps.now ?? Date.now;
    this.cooldowns = new RefugeCooldowns(now);
    this.warnOnce = createRateLimitedWarner(deps.warn, now);
    this.cooldownMs = deps.cooldownMs ?? DEFAULT_ACTIVITY_ECHO_COOLDOWN_MS;
  }

  async announce(event: AscensionRunFinishedEvent): Promise<AscensionEchoOutcome> {
    try {
      return await this.tryAnnounce(event);
    } catch (error) {
      await this.warnOnce(
        `ascension:${event.courseId}:error`,
        `Écho Ascension de <@${event.userId}> en échec : ${errorText(error)}`,
      );
      return skipped('failed');
    }
  }

  private async tryAnnounce(event: AscensionRunFinishedEvent): Promise<AscensionEchoOutcome> {
    const record = toAnnouncement(event);
    if (!record) return skipped('not-improved');

    const target = await this.deps.target();
    if (!target.channelId) return skipped('no-channel');

    const kind = record.serverRecord ? 'server-record' : 'personal-best';
    const lease = this.cooldowns.acquire(`${target.guildId}:${record.userId}:${record.courseId}:${kind}`, this.cooldownMs);
    if (!lease) return skipped('cooldown');

    try {
      const delivery = await this.deps.publisher.publish(target.channelId, ({ inThread }) =>
        ascensionRecordPayload(record, {
          showButton: target.contextualButtonsEnabled && target.activityButtons.ascension && !inThread,
        }),
      );
      if (delivery.ok === false) {
        lease.release();
        await this.warnOnce(
          `${target.guildId}:${target.channelId}:${delivery.reason}`,
          `Écho Ascension non envoyé : ${describeEchoRefusal(target.channelId, delivery.reason, delivery.detail)}.`,
        );
        return skipped('channel-unavailable');
      }
      lease.confirm();
      return { status: 'published', channelId: target.channelId, kind };
    } catch (error) {
      lease.release();
      throw error;
    }
  }
}
