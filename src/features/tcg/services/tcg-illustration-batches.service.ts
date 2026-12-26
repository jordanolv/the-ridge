import { TCG_ILLUSTRATION_ASPECT_RATIOS, type TcgIllustrationPricing } from '../tcg-illustration.types';
import type { TcgIllustrationImages } from './tcg-illustration.images';
import { illustrationActualCost } from './tcg-illustration.plan';
import {
  illustrationRequestBytes,
  isFinishedBatchState,
  TCG_ILLUSTRATION_INLINE_BUDGET_BYTES,
  TCG_ILLUSTRATION_REQUESTS_PER_BATCH,
  TcgIllustrationProviderError,
  type TcgIllustrationBatchStatus,
  type TcgIllustrationProvider,
  type TcgIllustrationRequest,
  type TcgIllustrationResult,
} from './tcg-illustration.provider';
import type { TcgIllustrationItemRecord, TcgIllustrationStore, TcgIllustrationSubmissionRecord } from './tcg-illustration.store';

export interface TcgIllustrationBatchesDeps {
  store: TcgIllustrationStore;
  provider: TcgIllustrationProvider;
  images: TcgIllustrationImages;
  newId: () => string;
  now: () => Date;
  warn: (message: string) => Promise<void>;
}

/** Plus long que l'envoi le plus lent (création ou téléchargement des résultats, 120 s chacun chez Gemini). */
export const TCG_ILLUSTRATION_LEASE_MS = 10 * 60_000;
export const TCG_ILLUSTRATION_POLL_MS = 60_000;
export const TCG_ILLUSTRATION_MAX_CREATE_ATTEMPTS = 5;
export const TCG_ILLUSTRATION_MAX_CANCEL_ATTEMPTS = 20;
export const TCG_ILLUSTRATION_CANCEL_UNCONFIRMED = 'Annulation non confirmée par le fournisseur';

const CANCEL_BACKOFF_CAP_MS = 30 * 60_000;

const QUEUE_SCAN = 200;
const DUE_SCAN = 20;
const PERMANENT_STATUSES = new Set([400, 401, 403, 404]);

const providerKey = (ref: { itemId: string; attempt: number }) => `${ref.itemId}:${ref.attempt}`;

const BATCH_FAILURES: Partial<Record<TcgIllustrationBatchStatus['state'], string>> = {
  expired: 'Lot expiré chez le fournisseur (48 h sans résultat) : régénère l’image',
  cancelled: 'Lot annulé chez le fournisseur',
};

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 300);
const providerStatus = (error: unknown) => (error instanceof TcgIllustrationProviderError ? error.status : null);

/**
 * Annule le lot chez le fournisseur. Sans nom connu, il est cherché par son nom d'affichage, sauf si rien n'a jamais été
 * envoyé. Un échec laisse la soumission en `cancelling` : le cron réessaie jusqu'à confirmation.
 */
export async function cancelIllustrationSubmission(
  deps: Pick<TcgIllustrationBatchesDeps, 'store' | 'provider' | 'now' | 'warn'>,
  submission: TcgIllustrationSubmissionRecord,
): Promise<void> {
  const done = (patch: { providerName?: string | null; error?: string | null }) =>
    deps.store.updateSubmission(submission.id, { state: 'cancelled', error: null, leaseUntil: deps.now(), ...patch }, ['cancelling']);
  const attempts = submission.cancelAttempts + 1;
  try {
    const name = submission.providerName ?? (submission.attempts > 0 ? await deps.provider.findBatch(submission.displayName) : null);
    if (name) await deps.provider.cancelBatch(name);
    await done({ providerName: name });
  } catch (error) {
    if (providerStatus(error) === 404) return void (await done({}));
    if (attempts >= TCG_ILLUSTRATION_MAX_CANCEL_ATTEMPTS) {
      await done({ error: `${TCG_ILLUSTRATION_CANCEL_UNCONFIRMED} : ${errorMessage(error)}` });
      await deps.warn(`Lot d’illustrations ${submission.displayName} : ${TCG_ILLUSTRATION_CANCEL_UNCONFIRMED.toLowerCase()} après ${attempts} essais, à vérifier dans Google AI Studio (${errorMessage(error)})`);
      return;
    }
    const now = deps.now();
    await deps.store.updateSubmission(
      submission.id,
      { cancelAttempts: attempts, error: errorMessage(error), leaseUntil: now, nextPollAt: new Date(now.getTime() + Math.min(TCG_ILLUSTRATION_POLL_MS * attempts, CANCEL_BACKOFF_CAP_MS)) },
      ['cancelling'],
    );
    if (attempts === 1) await deps.warn(`Annulation du lot d’illustrations ${submission.displayName} chez le fournisseur en échec, nouvel essai automatique : ${errorMessage(error)}`);
  }
}

export class TcgIllustrationBatchesService {
  constructor(private readonly deps: TcgIllustrationBatchesDeps) {}

  async tick(): Promise<void> {
    if (!this.deps.provider.status.ready) return;
    await this.queue();
    for (const submission of await this.deps.store.submissionsDue(this.deps.now(), DUE_SCAN)) {
      try {
        await this.process(submission.id);
      } catch (error) {
        console.error('[TCG] Lot d’illustrations en échec :', error);
      }
    }
  }

  private async queue(): Promise<void> {
    const queued = await this.deps.store.queuedItems(QUEUE_SCAN);
    const byLot = new Map<string, TcgIllustrationItemRecord[]>();
    for (const item of queued) byLot.set(item.lotId, [...(byLot.get(item.lotId) ?? []), item]);
    for (const items of byLot.values()) {
      const { guildId, lotId } = items[0];
      const lot = await this.deps.store.lot(guildId, lotId);
      if (!lot || lot.cancelledAt) continue;
      const sizes = new Map((await this.deps.store.files(guildId, items.flatMap(item => item.referenceIds))).map(file => [file.id, file.byteSize]));
      for (const chunk of chunked(items, item => requestBytes(item, sizes))) {
        const id = this.deps.newId();
        const now = this.deps.now();
        await this.deps.store.insertSubmission({
          id,
          guildId,
          lotId,
          displayName: `the-ridge-tcg-${id}`,
          model: lot.estimate.model,
          imageSize: lot.estimate.imageSize,
          items: chunk.map(item => ({ itemId: item.id, attempt: item.attempt })),
          state: 'creating',
          providerName: null,
          leaseUntil: new Date(now.getTime() + TCG_ILLUSTRATION_LEASE_MS),
          nextPollAt: now,
          attempts: 0,
          cancelAttempts: 0,
          error: null,
        });
        const claimed = await this.deps.store.claimItems(
          chunk.map(item => ({ itemId: item.id, attempt: item.attempt })),
          id,
        );
        await this.deps.store.updateSubmission(
          id,
          claimed.length
            ? { items: claimed.map(item => ({ itemId: item.id, attempt: item.attempt })), leaseUntil: this.deps.now() }
            : { items: [], state: 'collected' },
        );
      }
    }
  }

  async process(submissionId: string): Promise<void> {
    const now = this.deps.now();
    const submission = await this.deps.store.takeSubmission(submissionId, now, new Date(now.getTime() + TCG_ILLUSTRATION_LEASE_MS));
    if (!submission) return;
    if (submission.state === 'creating') await this.create(submission);
    else if (submission.state === 'submitted') await this.poll(submission);
    else if (submission.state === 'cancelling') await cancelIllustrationSubmission(this.deps, submission);
  }

  private async create(submission: TcgIllustrationSubmissionRecord): Promise<void> {
    const attempts = submission.attempts + 1;
    await this.deps.store.updateSubmission(submission.id, { attempts });
    try {
      const name = (submission.attempts > 0 ? await this.deps.provider.findBatch(submission.displayName) : null) ?? (await this.send(submission));
      if (!name) return;
      const submitted = await this.deps.store.updateSubmission(
        submission.id,
        { state: 'submitted', providerName: name, error: null, leaseUntil: this.deps.now(), nextPollAt: new Date(this.deps.now().getTime() + TCG_ILLUSTRATION_POLL_MS) },
        ['creating'],
      );
      if (!submitted) await this.reconcileLostCreate(submission, name);
    } catch (error) {
      const status = providerStatus(error);
      if ((status !== null && PERMANENT_STATUSES.has(status)) || attempts >= TCG_ILLUSTRATION_MAX_CREATE_ATTEMPTS) {
        await this.failSubmission(submission, `Envoi refusé : ${errorMessage(error)}`);
        return;
      }
      await this.deps.store.updateSubmission(
        submission.id,
        { error: errorMessage(error), leaseUntil: new Date(this.deps.now().getTime() + TCG_ILLUSTRATION_POLL_MS * attempts) },
        ['creating'],
      );
    }
  }

  /**
   * L'écriture qui suit la création a été perdue. Lot annulé pendant l'envoi : le lot distant, désormais nommé, est annulé
   * à son tour. Soumission reprise par un autre passage qui a gardé un autre lot : celui-ci est un doublon, annulé aussitôt.
   */
  private async reconcileLostCreate(submission: TcgIllustrationSubmissionRecord, name: string): Promise<void> {
    const current = await this.currentSubmission(submission);
    if (!current || current.providerName === name) return;
    if (current.providerName === null && (current.state === 'cancelling' || current.state === 'cancelled')) {
      await this.deps.store.updateSubmission(submission.id, { state: 'cancelling', providerName: name, error: null }, [current.state]);
      const adopted = await this.currentSubmission(submission);
      if (adopted?.state === 'cancelling' && adopted.providerName === name) await cancelIllustrationSubmission(this.deps, adopted);
      return;
    }
    await this.deps.provider
      .cancelBatch(name)
      .catch(error => this.deps.warn(`Lot d’illustrations en double ${name} (${submission.displayName}) : annulation impossible, à vérifier dans Google AI Studio (${errorMessage(error)})`));
  }

  private async currentSubmission(submission: TcgIllustrationSubmissionRecord) {
    return (await this.deps.store.lotSubmissions(submission.guildId, submission.lotId)).find(row => row.id === submission.id) ?? null;
  }

  private async send(submission: TcgIllustrationSubmissionRecord): Promise<string | null> {
    const items = new Map((await this.deps.store.submissionItems(submission.id)).map(item => [item.id, item]));
    const requests: TcgIllustrationRequest[] = [];
    const sent: TcgIllustrationSubmissionRecord['items'] = [];
    for (const ref of submission.items) {
      const item = items.get(ref.itemId);
      if (!item || item.attempt !== ref.attempt) continue;
      const references = await Promise.all(item.referenceIds.map(id => this.deps.store.readFile(item.guildId, id)));
      if (item.memberId && references.some(reference => !reference)) {
        await this.failItem(item, submission.id, 'Une photo de référence a été supprimée');
        continue;
      }
      requests.push({
        key: providerKey(ref),
        prompt: item.prompt,
        references: references.flatMap(reference => (reference ? [{ data: reference.data, contentType: reference.file.contentType }] : [])),
        aspectRatio: TCG_ILLUSTRATION_ASPECT_RATIOS[item.framing],
        imageSize: submission.imageSize,
      });
      sent.push(ref);
    }
    await this.deps.store.updateSubmission(submission.id, { items: sent });
    if (requests.length === 0) {
      await this.deps.store.updateSubmission(submission.id, { state: 'collected', leaseUntil: this.deps.now() }, ['creating']);
      return null;
    }
    const { name } = await this.deps.provider.createBatch({ displayName: submission.displayName, model: submission.model, requests });
    return name;
  }

  private async poll(submission: TcgIllustrationSubmissionRecord): Promise<void> {
    const later = () => new Date(this.deps.now().getTime() + TCG_ILLUSTRATION_POLL_MS);
    let status: TcgIllustrationBatchStatus;
    try {
      status = await this.deps.provider.getBatch(submission.providerName!, submission.items.map(providerKey));
    } catch (error) {
      await this.deps.store.updateSubmission(submission.id, { error: errorMessage(error), nextPollAt: later(), leaseUntil: this.deps.now() }, ['submitted']);
      return;
    }
    if (!isFinishedBatchState(status.state)) {
      await this.deps.store.updateSubmission(submission.id, { error: null, nextPollAt: later(), leaseUntil: this.deps.now() }, ['submitted']);
      return;
    }
    if (status.state !== 'succeeded' || !status.results) {
      await this.failSubmission(submission, BATCH_FAILURES[status.state] ?? `Lot en échec chez le fournisseur : ${status.error ?? 'sans détail'}`);
      return;
    }
    const lot = await this.deps.store.lot(submission.guildId, submission.lotId);
    const results = new Map(status.results.map(result => [result.key, result]));
    for (const ref of submission.items) await this.collect(submission, ref, results.get(providerKey(ref)), lot?.estimate.pricing ?? null);
    await this.deps.store.updateSubmission(submission.id, { state: 'collected', error: null, leaseUntil: this.deps.now() }, ['submitted']);
  }

  private async collect(
    submission: TcgIllustrationSubmissionRecord,
    ref: { itemId: string; attempt: number },
    result: TcgIllustrationResult | undefined,
    pricing: TcgIllustrationPricing | null,
  ): Promise<void> {
    const item = await this.deps.store.item(submission.guildId, ref.itemId);
    if (!item || item.status !== 'submitted' || item.submissionId !== submission.id || item.attempt !== ref.attempt) return;
    const costUsd = item.costUsd + (pricing ? illustrationActualCost(pricing, result?.usage ?? null) : 0);
    if (!result?.image) return this.failItem(item, submission.id, result?.error ?? 'Réponse absente du lot', costUsd);
    const inspected = await this.deps.images.inspect(result.image.data);
    if (inspected.ok === false) return this.failItem(item, submission.id, 'Image renvoyée illisible', costUsd);
    const file = await this.deps.store.saveFile(item.guildId, { kind: 'candidate', ownerKey: providerKey(ref), ...inspected.image });
    const updated = await this.deps.store.updateItem(
      item.guildId,
      item.id,
      { statuses: ['submitted'], attempt: ref.attempt, submissionId: submission.id },
      { status: 'ready', candidateFileId: file.id, error: null, costUsd, submissionId: null },
    );
    if (!updated) {
      const current = await this.deps.store.item(item.guildId, item.id);
      if (current?.candidateFileId !== file.id) await this.deps.store.removeFiles(item.guildId, [file.id]);
    } else if (item.candidateFileId && item.candidateFileId !== file.id) await this.deps.store.removeFiles(item.guildId, [item.candidateFileId]);
  }

  private async failItem(item: TcgIllustrationItemRecord, submissionId: string, error: string, costUsd = item.costUsd): Promise<void> {
    await this.deps.store.updateItem(item.guildId, item.id, { statuses: ['submitted'], attempt: item.attempt, submissionId }, { status: 'failed', error, costUsd, submissionId: null });
  }

  private async failSubmission(submission: TcgIllustrationSubmissionRecord, error: string): Promise<void> {
    for (const item of await this.deps.store.submissionItems(submission.id)) await this.failItem(item, submission.id, error);
    if (!(await this.deps.store.updateSubmission(submission.id, { state: 'failed', error, leaseUntil: this.deps.now() }, ['creating', 'submitted']))) return;
    await this.deps.warn(`Lot d’illustrations ${submission.displayName} en échec (${submission.items.length} image(s)) : ${error}`);
  }
}

const requestBytes = (item: TcgIllustrationItemRecord, sizes: Map<string, number>) =>
  illustrationRequestBytes(
    item.prompt,
    item.referenceIds.map(id => sizes.get(id) ?? 0),
  );

function chunked<T>(items: readonly T[], bytesOf: (item: T) => number): T[][] {
  const chunks: T[][] = [];
  let current: T[] = [];
  let bytes = 0;
  for (const item of items) {
    const size = bytesOf(item);
    if (current.length && (current.length >= TCG_ILLUSTRATION_REQUESTS_PER_BATCH || bytes + size > TCG_ILLUSTRATION_INLINE_BUDGET_BYTES)) {
      chunks.push(current);
      current = [];
      bytes = 0;
    }
    current.push(item);
    bytes += size;
  }
  if (current.length) chunks.push(current);
  return chunks;
}
