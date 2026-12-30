import type { TcgOpeningRecord, TcgOpeningStore, TcgPublicationOutcome } from './tcg-opening.store';

const LEASE_MS = 30_000;
/** Discord rend le message déjà créé pour un même `nonce` pendant quelques minutes : au-delà, aucun renvoi. */
export const TCG_NONCE_WINDOW_MS = 120_000;
const RETRY_MS = 15_000;
const DUE_BATCH = 10;

/** Le salon ou Discord a refusé : réessayer ne changera rien. */
export class TcgPublicationRefusedError extends Error {}

/** Échec avant tout appel d'envoi : Discord n'a rien reçu, la fenêtre du `nonce` ne s'applique pas. */
export class TcgPublicationNotSentError extends Error {}

export interface TcgPublicationGateway {
  send(channelId: string, opening: TcgOpeningRecord): Promise<string>;
}

export interface TcgPublicationDeps {
  store: Pick<TcgOpeningStore, 'markRevealed' | 'claimPublication' | 'completePublication' | 'duePublications' | 'abandonUncertain'>;
  gateway: TcgPublicationGateway;
  channelId(guildId: string): Promise<string | null>;
  report(opening: TcgOpeningRecord, outcome: Exclude<TcgPublicationOutcome, { status: 'published' }>): Promise<void>;
  now(): number;
}

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

export class TcgPublicationService {
  constructor(private readonly deps: TcgPublicationDeps) {}

  async reveal(openingId: string): Promise<void> {
    await this.deps.store.markRevealed(openingId, new Date(this.deps.now()));
    await this.publish(openingId);
  }

  async publishDue(): Promise<number> {
    const now = new Date(this.deps.now());
    const nonceSince = new Date(now.getTime() - TCG_NONCE_WINDOW_MS);
    for (const opening of await this.deps.store.abandonUncertain(now, nonceSince, DUE_BATCH)) {
      await this.deps.report(opening, { status: 'failed', channelId: opening.publishChannelId, error: 'issue de l’envoi inconnue, pas de renvoi' });
    }
    let published = 0;
    for (const openingId of await this.deps.store.duePublications(now, nonceSince, DUE_BATCH)) {
      if (await this.publish(openingId)) published++;
    }
    return published;
  }

  async publish(openingId: string): Promise<boolean> {
    const now = this.deps.now();
    const leaseUntil = new Date(now + LEASE_MS);
    const opening = await this.deps.store.claimPublication(openingId, new Date(now), leaseUntil, new Date(now - TCG_NONCE_WINDOW_MS));
    if (!opening) return false;

    let channelId: string | null = opening.publishChannelId;
    try {
      channelId ??= await this.deps.channelId(opening.guildId);
    } catch (error) {
      return this.complete(opening, leaseUntil, { status: 'pending', channelId: null, nextAttemptAt: new Date(now + RETRY_MS), error: errorText(error), reachedDiscord: false });
    }
    if (!channelId) {
      return this.complete(opening, leaseUntil, { status: 'skipped', channelId: null, error: 'aucun salon d’activité configuré' });
    }

    try {
      const messageId = await this.deps.gateway.send(channelId, opening);
      return this.complete(opening, leaseUntil, { status: 'published', channelId, messageId });
    } catch (error) {
      if (error instanceof TcgPublicationRefusedError) return this.complete(opening, leaseUntil, { status: 'failed', channelId, error: error.message });
      const reachedDiscord = !(error instanceof TcgPublicationNotSentError);
      return this.complete(opening, leaseUntil, { status: 'pending', channelId, nextAttemptAt: new Date(this.deps.now() + RETRY_MS), error: errorText(error), reachedDiscord });
    }
  }

  private async complete(opening: TcgOpeningRecord, leaseUntil: Date, outcome: TcgPublicationOutcome): Promise<boolean> {
    const written = await this.deps.store.completePublication(opening.openingId, leaseUntil, outcome);
    if (written && outcome.status !== 'published' && outcome.status !== 'pending') await this.deps.report(opening, outcome);
    return written && outcome.status === 'published';
  }
}
