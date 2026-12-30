import type { ExpeditionPublicationOutcome, ExpeditionRun } from '../expedition.types';
import type { ExpeditionRunStore } from './expedition.store';

const LEASE_MS = 30_000;
/** Discord rend le message déjà créé pour un même `nonce` pendant quelques minutes : au-delà, aucun renvoi. */
export const EXPEDITION_NONCE_WINDOW_MS = 120_000;
const RETRY_MS = 15_000;
const DUE_BATCH = 10;

/** Le salon ou Discord a refusé : réessayer ne changera rien. */
export class ExpeditionPublicationRefusedError extends Error {}

/** Échec avant tout appel d'envoi : Discord n'a rien reçu, la fenêtre du `nonce` ne s'applique pas. */
export class ExpeditionPublicationNotSentError extends Error {}

export interface ExpeditionPublicationGateway {
  send(channelId: string, run: ExpeditionRun): Promise<string>;
}

export interface ExpeditionPublicationDeps {
  store: Pick<ExpeditionRunStore, 'claimPublication' | 'completePublication' | 'duePublications' | 'abandonUncertain'>;
  gateway: ExpeditionPublicationGateway;
  channelId(guildId: string): Promise<string | null>;
  report(run: ExpeditionRun, outcome: Exclude<ExpeditionPublicationOutcome, { status: 'published' | 'pending' }>): Promise<void>;
  now(): number;
}

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

export class ExpeditionPublicationService {
  constructor(private readonly deps: ExpeditionPublicationDeps) {}

  async publishDue(): Promise<number> {
    const now = new Date(this.deps.now());
    const nonceSince = new Date(now.getTime() - EXPEDITION_NONCE_WINDOW_MS);
    for (const run of await this.deps.store.abandonUncertain(now, nonceSince, DUE_BATCH)) {
      await this.deps.report(run, { status: 'failed', channelId: run.publishChannelId, error: 'issue de l’envoi inconnue, pas de renvoi' });
    }
    let published = 0;
    for (const runId of await this.deps.store.duePublications(now, nonceSince, DUE_BATCH)) {
      if (await this.publish(runId)) published++;
    }
    return published;
  }

  async publish(runId: string): Promise<boolean> {
    const now = this.deps.now();
    const leaseUntil = new Date(now + LEASE_MS);
    const run = await this.deps.store.claimPublication(runId, new Date(now), leaseUntil, new Date(now - EXPEDITION_NONCE_WINDOW_MS));
    if (!run) return false;

    let channelId: string | null = run.publishChannelId;
    try {
      channelId ??= await this.deps.channelId(run.guildId);
    } catch (error) {
      return this.complete(run, leaseUntil, { status: 'pending', channelId: null, nextAttemptAt: new Date(now + RETRY_MS), error: errorText(error), reachedDiscord: run.publishReachedDiscord });
    }
    if (!channelId) return this.complete(run, leaseUntil, { status: 'skipped', channelId: null, error: 'aucun salon d’activité configuré' });

    try {
      const messageId = await this.deps.gateway.send(channelId, run);
      return this.complete(run, leaseUntil, { status: 'published', channelId, messageId });
    } catch (error) {
      if (error instanceof ExpeditionPublicationRefusedError) return this.complete(run, leaseUntil, { status: 'failed', channelId, error: error.message });
      const reachedDiscord = run.publishReachedDiscord || !(error instanceof ExpeditionPublicationNotSentError);
      return this.complete(run, leaseUntil, { status: 'pending', channelId, nextAttemptAt: new Date(this.deps.now() + RETRY_MS), error: errorText(error), reachedDiscord });
    }
  }

  private async complete(run: ExpeditionRun, leaseUntil: Date, outcome: ExpeditionPublicationOutcome): Promise<boolean> {
    const written = await this.deps.store.completePublication(run.runId, leaseUntil, outcome);
    if (written && outcome.status !== 'published' && outcome.status !== 'pending') await this.deps.report(run, outcome);
    return written && outcome.status === 'published';
  }
}
