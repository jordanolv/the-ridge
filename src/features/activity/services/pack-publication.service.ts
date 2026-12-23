import type { PackOpeningRecord, PackOpeningStore, PublicationOutcome, PublishStatus } from './pack-opening.store';

/** Couvre une tentative entière, renvois automatiques de discord.js compris. */
const LEASE_MS = 120_000;
const MAX_ATTEMPTS = 5;
const RETRY_BASE_MS = 15_000;
const MAX_AGE_MS = 24 * 3600_000;
const SWEEP_BATCH = 20;

/** Refus définitif : réessayer ne changerait rien (salon introuvable, permission manquante…). */
export class PublicationRefusedError extends Error {}

export type ExistingPublicationCheck =
  | { status: 'found'; messageId: string }
  | { status: 'absent' }
  | { status: 'uncertain'; scanned: number };

export interface PackPublicationGateway {
  /** Recherche paginée du message d'une tentative précédente dont l'issue est inconnue. */
  findExisting(channelId: string, opening: PackOpeningRecord): Promise<ExistingPublicationCheck>;
  send(channelId: string, opening: PackOpeningRecord): Promise<string>;
}

export interface PackPublicationDeps {
  store: PackOpeningStore;
  gateway: PackPublicationGateway;
  channelId(opening: PackOpeningRecord): Promise<string | null>;
  announce(opening: PackOpeningRecord): void;
  report(opening: PackOpeningRecord, outcome: Extract<PublicationOutcome, { status: 'skipped' | 'failed' }>): Promise<void>;
  now(): number;
}

const describe = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 300);

export class PackPublicationService {
  constructor(private readonly deps: PackPublicationDeps) {}

  async reveal(openingId: string): Promise<PublishStatus | null> {
    const revealed = await this.deps.store.markRevealed(openingId, new Date(this.deps.now()));
    if (revealed) this.deps.announce(revealed);
    return this.publish(openingId);
  }

  async sweep(): Promise<void> {
    const due = await this.deps.store.duePublications(new Date(this.deps.now()), SWEEP_BATCH);
    for (const openingId of due) {
      await this.reveal(openingId).catch(error => console.error(`[Activity] publication du pack ${openingId} :`, error));
    }
  }

  private async publish(openingId: string): Promise<PublishStatus | null> {
    const now = this.deps.now();
    const leaseUntil = new Date(now + LEASE_MS);
    const opening = await this.deps.store.claimPublication(openingId, new Date(now), leaseUntil);
    if (!opening) return null;

    const outcome = await this.attempt(opening, now, leaseUntil);
    if (!outcome) return null;
    const recorded = await this.deps.store.completePublication(openingId, leaseUntil, outcome);
    if (recorded && (outcome.status === 'failed' || outcome.status === 'skipped')) {
      await this.deps.report(opening, outcome).catch(() => undefined);
    }
    return outcome.status;
  }

  private retryOrFail(opening: PackOpeningRecord, channelId: string | null, now: number, error: unknown): PublicationOutcome {
    if (error instanceof PublicationRefusedError || opening.publishAttempts >= MAX_ATTEMPTS) {
      return { status: 'failed', channelId, error: describe(error) };
    }
    const nextAttemptAt = new Date(now + RETRY_BASE_MS * 2 ** (opening.publishAttempts - 1));
    return { status: 'pending', channelId, nextAttemptAt, error: describe(error) };
  }

  private async attempt(opening: PackOpeningRecord, now: number, leaseUntil: Date): Promise<PublicationOutcome | null> {
    let channelId = opening.publishChannelId;
    if (!channelId) {
      try {
        channelId = await this.deps.channelId(opening);
      } catch (error) {
        return this.retryOrFail(opening, null, now, error);
      }
      if (!channelId) return { status: 'skipped', channelId: null, error: 'Aucun salon de publication configuré' };
    }

    const expired = now - opening.createdAt.getTime() > MAX_AGE_MS;

    try {
      if (opening.publishAttempts > 1) {
        const existing = await this.deps.gateway.findExisting(channelId, opening);
        if (existing.status === 'found') return { status: 'published', channelId, messageId: existing.messageId };
        if (existing.status === 'uncertain') {
          return {
            status: 'failed',
            channelId,
            error: `Envoi précédent invérifiable après ${existing.scanned} messages : aucun renvoi automatique`,
          };
        }
        if (expired) {
          return { status: 'failed', channelId, error: 'Ouverture expirée (> 24 h) : absente du salon, non publiée' };
        }
      } else if (expired) {
        return { status: 'failed', channelId, error: 'Ouverture expirée (> 24 h) avant publication' };
      }

      if (opening.publishChannelId === null) {
        const bound = await this.deps.store.bindPublicationChannel(opening.openingId, leaseUntil, channelId);
        if (!bound) return null;
      }

      return { status: 'published', channelId, messageId: await this.deps.gateway.send(channelId, opening) };
    } catch (error) {
      return this.retryOrFail(opening, channelId, now, error);
    }
  }
}
