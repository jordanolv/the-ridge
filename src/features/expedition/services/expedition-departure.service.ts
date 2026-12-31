import type { ExpeditionRun } from '../expedition.types';

export type ExpeditionDepartureOutcome =
  | { status: 'published'; channelId: string; messageId: string }
  | { status: 'duplicate' }
  | { status: 'skipped'; reason: 'no-channel' }
  | { status: 'failed'; channelId: string | null; error: string };

export interface ExpeditionDepartureDeps {
  channelId(guildId: string): Promise<string | null>;
  send(channelId: string, run: ExpeditionRun): Promise<string>;
  warn(message: string): Promise<void>;
  now?: () => number;
}

const WARNING_INTERVAL_MS = 3600_000;
const MAX_REMEMBERED_RUNS = 500;

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 300);

export class ExpeditionDepartureService {
  private readonly announced = new Set<string>();
  private readonly lastWarnings = new Map<string, number>();

  constructor(private readonly deps: ExpeditionDepartureDeps) {}

  async announce(run: ExpeditionRun): Promise<ExpeditionDepartureOutcome> {
    if (this.announced.has(run.runId)) return { status: 'duplicate' };
    this.remember(run.runId);

    let channelId: string | null = null;
    try {
      channelId = await this.deps.channelId(run.guildId);
      if (!channelId) {
        await this.warnOnce(`${run.guildId}:no-channel`, 'Départ d’expédition non annoncé : aucun salon d’activité configuré.');
        return { status: 'skipped', reason: 'no-channel' };
      }
      const messageId = await this.deps.send(channelId, run);
      return { status: 'published', channelId, messageId };
    } catch (error) {
      const detail = errorText(error);
      await this.warnOnce(`${run.guildId}:${channelId ?? 'resolve'}:error`, `Départ d’expédition de <@${run.userId}> non annoncé : ${detail}`);
      return { status: 'failed', channelId, error: detail };
    }
  }

  private remember(runId: string): void {
    this.announced.add(runId);
    if (this.announced.size > MAX_REMEMBERED_RUNS) {
      const oldest = this.announced.values().next().value;
      if (oldest !== undefined) this.announced.delete(oldest);
    }
  }

  private async warnOnce(key: string, message: string): Promise<void> {
    const now = (this.deps.now ?? Date.now)();
    const last = this.lastWarnings.get(key);
    if (last !== undefined && now - last < WARNING_INTERVAL_MS) return;
    this.lastWarnings.set(key, now);
    await this.deps.warn(message).catch(() => undefined);
  }
}
