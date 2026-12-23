import type { PeakHuntersPublicationTarget } from '../../../shared/refuge/peak-hunters-channel';
import type { LaunchedExpedition } from './expedition-publication.view';

export type ExpeditionPublicationOutcome =
  | { status: 'published'; channelId: string; messageId: string }
  | { status: 'skipped' }
  | { status: 'failed'; channelId: string | null; error: string };

export interface ExpeditionPublicationDeps {
  target(): Promise<PeakHuntersPublicationTarget>;
  send(channelId: string, expedition: LaunchedExpedition, options: { contextualButtonsEnabled: boolean }): Promise<string>;
  report(expedition: LaunchedExpedition, outcome: Exclude<ExpeditionPublicationOutcome, { status: 'published' }>): Promise<void>;
}

const describe = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 300);

/** L'expédition est déjà débitée et tirée : une publication ratée se journalise sans jamais remonter à l'appelant. */
export class ExpeditionPublicationService {
  constructor(private readonly deps: ExpeditionPublicationDeps) {}

  async publish(expedition: LaunchedExpedition): Promise<ExpeditionPublicationOutcome> {
    const outcome = await this.attempt(expedition);
    if (outcome.status !== 'published') await this.deps.report(expedition, outcome).catch(() => undefined);
    return outcome;
  }

  private async attempt(expedition: LaunchedExpedition): Promise<ExpeditionPublicationOutcome> {
    let channelId: string | null = null;
    try {
      const target = await this.deps.target();
      channelId = target.channelId;
      if (!channelId) return { status: 'skipped' };
      const messageId = await this.deps.send(channelId, expedition, { contextualButtonsEnabled: target.contextualButtonsEnabled });
      return { status: 'published', channelId, messageId };
    } catch (error) {
      return { status: 'failed', channelId, error: describe(error) };
    }
  }
}
