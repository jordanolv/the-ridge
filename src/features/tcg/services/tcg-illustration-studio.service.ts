import { tcgAssetUrl, type TcgAssetUploadView, type TcgCardView, type TcgSetView } from '../tcg.types';
import {
  roundUsd,
  tcgIllustrationFileUrl,
  TCG_ILLUSTRATION_CONSENT_TEXT,
  TCG_ILLUSTRATION_CONSENT_VERSION,
  TCG_ILLUSTRATION_ITEM_STATUSES,
  TCG_ILLUSTRATION_PHOTOS_PER_MEMBER,
  TCG_ILLUSTRATION_STYLE_REFERENCES,
  type TcgIllustrationAssignResult,
  type TcgIllustrationEntry,
  type TcgIllustrationEstimate,
  type TcgIllustrationFileView,
  type TcgIllustrationItemStatus,
  type TcgIllustrationItemView,
  type TcgIllustrationLotSummary,
  type TcgIllustrationLotView,
  type TcgIllustrationPlan,
  type TcgIllustrationCardToReview,
  type TcgIllustrationStudioView,
  type TcgIllustrationSubjectRemoval,
  type TcgIllustrationSubjectView,
} from '../tcg-illustration.types';
import type { TcgResult } from './tcg-catalog.service';
import { isTcgRequestId } from './tcg-opening.service';
import { cancelIllustrationSubmission, TCG_ILLUSTRATION_CANCEL_UNCONFIRMED } from './tcg-illustration-batches.service';
import type { TcgIllustrationImages } from './tcg-illustration.images';
import { buildIllustrationPrompt, estimateIllustrationItems, expandIllustrationPlan, type TcgIllustrationPlannedItem } from './tcg-illustration.plan';
import type { TcgIllustrationProvider } from './tcg-illustration.provider';
import { defaultIllustrationCatalog, defaultIllustrationGeneration, illustrationPlanFields, illustrationStudioFields, isMemberId } from './tcg-illustration.rules';
import type {
  TcgIllustrationFileRecord,
  TcgIllustrationItemRecord,
  TcgIllustrationLotRecord,
  TcgIllustrationNewItem,
  TcgIllustrationStore,
  TcgIllustrationStudioRecord,
  TcgIllustrationSubjectRecord,
} from './tcg-illustration.store';

export interface TcgIllustrationCards {
  findCard(guildId: string, cardId: string): Promise<TcgCardView | null>;
  findSet(guildId: string, setId: string): Promise<TcgSetView | null>;
  uploadImage(guildId: string, data: Buffer): Promise<TcgResult<TcgAssetUploadView>>;
  setCardImage(guildId: string, cardId: string, assetId: string | null): Promise<TcgResult<TcgCardView>>;
  assetExists(guildId: string, assetId: string): Promise<boolean>;
}

export interface TcgIllustrationStudioDeps {
  store: TcgIllustrationStore;
  provider: TcgIllustrationProvider;
  images: TcgIllustrationImages;
  cards: TcgIllustrationCards;
  now: () => Date;
  warn: (message: string) => Promise<void>;
}

type Result<T> = TcgResult<T>;

const fail = (status: number, error: string) => ({ ok: false as const, status, error });
const ok = <T>(data: T): Result<T> => ({ ok: true, data });

const LOTS_SHOWN = 20;
const COST_TOLERANCE_USD = 0.00005;
const REVIEWABLE: readonly TcgIllustrationItemStatus[] = ['ready', 'approved', 'rejected'];
const REGENERABLE: readonly TcgIllustrationItemStatus[] = ['ready', 'failed', 'rejected', 'approved', 'cancelled'];
const IN_FLIGHT: readonly TcgIllustrationItemStatus[] = ['queued', 'submitted'];
const LOT_CANCELLED = 'Ce lot a été annulé : lance un nouveau lot pour régénérer cette image';
const CONSENT_WITHDRAWN = 'Le membre de cette illustration a été retiré de l’atelier';
const REMOVAL_PASSES = 5;

const fileView = (file: TcgIllustrationFileRecord): TcgIllustrationFileView => ({
  id: file.id,
  url: tcgIllustrationFileUrl(file.id),
  contentType: file.contentType,
  byteSize: file.byteSize,
  width: file.width,
  height: file.height,
  createdAt: file.createdAt.toISOString(),
});

const emptyCounts = () => Object.fromEntries(TCG_ILLUSTRATION_ITEM_STATUSES.map(status => [status, 0])) as Record<TcgIllustrationItemStatus, number>;

const sameUsd = (left: unknown, right: number) => typeof left === 'number' && Number.isFinite(left) && Math.abs(left - right) <= COST_TOLERANCE_USD;

const usd = (value: number) => `${value.toFixed(4)} $`;

interface PlanContext {
  studio: TcgIllustrationStudioRecord;
  subjects: Map<string, TcgIllustrationSubjectRecord>;
}

export class TcgIllustrationStudioService {
  constructor(private readonly deps: TcgIllustrationStudioDeps) {}

  async studio(guildId: string): Promise<TcgIllustrationStudioRecord> {
    const saved = await this.deps.store.studio(guildId);
    return saved ?? { catalog: defaultIllustrationCatalog(), generation: defaultIllustrationGeneration(), styleReferenceIds: [] };
  }

  async view(guildId: string): Promise<TcgIllustrationStudioView> {
    const [studio, subjects, lots] = await Promise.all([this.studio(guildId), this.deps.store.subjects(guildId), this.deps.store.lots(guildId, LOTS_SHOWN)]);
    const fileIds = [...studio.styleReferenceIds, ...subjects.flatMap(subject => subject.photoIds)];
    const files = new Map((await this.deps.store.files(guildId, fileIds)).map(file => [file.id, file]));
    const viewsOf = (ids: string[]) => ids.flatMap(id => (files.has(id) ? [fileView(files.get(id)!)] : []));
    return {
      catalog: studio.catalog,
      generation: studio.generation,
      styleReferences: viewsOf(studio.styleReferenceIds),
      subjects: subjects.map(subject => this.subjectView(subject, viewsOf(subject.photoIds))),
      provider: this.deps.provider.status,
      lots: await this.lotSummaries(guildId, lots),
      consent: { version: TCG_ILLUSTRATION_CONSENT_VERSION, text: TCG_ILLUSTRATION_CONSENT_TEXT },
    };
  }

  async saveCatalog(guildId: string, input: unknown): Promise<Result<TcgIllustrationStudioView>> {
    const studio = await this.studio(guildId);
    const fields = illustrationStudioFields(input, studio);
    if (fields.ok === false) return fail(400, fields.error);
    await this.deps.store.saveStudio(guildId, fields.value);
    return ok(await this.view(guildId));
  }

  async addStyleReference(guildId: string, data: Buffer | null | undefined): Promise<Result<TcgIllustrationFileView>> {
    const studio = await this.studio(guildId);
    if (!(await this.deps.store.studio(guildId))) await this.deps.store.saveStudio(guildId, studio);
    if (studio.styleReferenceIds.length >= TCG_ILLUSTRATION_STYLE_REFERENCES) return fail(409, `${TCG_ILLUSTRATION_STYLE_REFERENCES} références de style au maximum`);
    const normalized = await this.deps.images.normalizeReference(data);
    if (normalized.ok === false) return normalized;
    const file = await this.deps.store.saveFile(guildId, { kind: 'style', ownerKey: 'style', ...normalized.image });
    if (!(await this.deps.store.addStyleReference(guildId, file.id, TCG_ILLUSTRATION_STYLE_REFERENCES))) {
      await this.deps.store.removeFiles(guildId, [file.id]);
      return fail(409, `${TCG_ILLUSTRATION_STYLE_REFERENCES} références de style au maximum`);
    }
    return ok(fileView(file));
  }

  async removeStyleReference(guildId: string, fileId: string): Promise<Result<{ removed: true }>> {
    if (!(await this.deps.store.removeStyleReference(guildId, fileId))) return fail(404, 'Référence de style introuvable');
    await this.deps.store.removeFiles(guildId, [fileId]);
    return ok({ removed: true });
  }

  async saveSubject(guildId: string, adminId: string, input: unknown): Promise<Result<TcgIllustrationSubjectView>> {
    const raw = (input ?? {}) as Record<string, unknown>;
    if (!isMemberId(raw.memberId)) return fail(400, 'Identifiant Discord du membre invalide');
    const displayName = typeof raw.displayName === 'string' ? raw.displayName.replace(/\s+/g, ' ').trim().slice(0, 60) : '';
    if (!displayName) return fail(400, 'Nom du membre obligatoire');
    if (raw.consent !== true || raw.consentVersion !== TCG_ILLUSTRATION_CONSENT_VERSION) return fail(400, 'Le consentement du membre doit être confirmé');
    const subject = await this.deps.store.saveConsent(guildId, raw.memberId, displayName, {
      version: TCG_ILLUSTRATION_CONSENT_VERSION,
      confirmedBy: adminId,
      confirmedAt: this.deps.now(),
    });
    const files = await this.deps.store.files(guildId, subject.photoIds);
    return ok(this.subjectView(subject, files.map(fileView)));
  }

  async addPhoto(guildId: string, memberId: string, data: Buffer | null | undefined): Promise<Result<TcgIllustrationFileView>> {
    const subject = await this.deps.store.subject(guildId, memberId);
    if (!subject) return fail(404, 'Confirme d’abord le consentement du membre');
    if (subject.photoIds.length >= TCG_ILLUSTRATION_PHOTOS_PER_MEMBER) return fail(409, `${TCG_ILLUSTRATION_PHOTOS_PER_MEMBER} photos par membre au maximum`);
    const normalized = await this.deps.images.normalizeReference(data);
    if (normalized.ok === false) return normalized;
    const file = await this.deps.store.saveFile(guildId, { kind: 'photo', ownerKey: memberId, ...normalized.image });
    if (!(await this.deps.store.addPhoto(guildId, memberId, file.id, TCG_ILLUSTRATION_PHOTOS_PER_MEMBER))) {
      await this.deps.store.removeFiles(guildId, [file.id]);
      return fail(409, `${TCG_ILLUSTRATION_PHOTOS_PER_MEMBER} photos par membre au maximum`);
    }
    return ok(fileView(file));
  }

  async removePhoto(guildId: string, memberId: string, fileId: string): Promise<Result<{ removed: true }>> {
    if (!(await this.deps.store.removePhoto(guildId, memberId, fileId))) return fail(404, 'Photo introuvable');
    await this.deps.store.removeFiles(guildId, [fileId]);
    return ok({ removed: true });
  }

  /** Retire le membre : photos, demandes en attente et illustrations non associées. Les cartes déjà illustrées sont listées pour être revues à la main. */
  async removeSubject(guildId: string, memberId: string): Promise<Result<TcgIllustrationSubjectRemoval>> {
    const subject = await this.deps.store.removeSubject(guildId, memberId);
    if (subject) await this.deps.store.removeFiles(guildId, subject.photoIds);
    const detached = await this.detachMemberItems(guildId, memberId);
    if (detached.ok === false) return detached;
    if (!subject && detached.data.candidates.length === 0 && detached.data.items.length === 0) return fail(404, 'Membre introuvable');
    await this.deps.store.removeFiles(guildId, detached.data.candidates);
    const cardsToReview = await this.cardsShowing(guildId, detached.data.items);
    return ok({ photosDeleted: subject?.photoIds.length ?? 0, candidatesDeleted: detached.data.candidates.length, cardsToReview });
  }

  /** Un résultat peut arriver pendant le retrait : chaque écriture perdue est rejouée sur l'état relu, jusqu'à ce que rien ne bouge. */
  private async detachMemberItems(guildId: string, memberId: string): Promise<Result<{ items: TcgIllustrationItemRecord[]; candidates: string[] }>> {
    const candidates: string[] = [];
    for (let pass = 0; pass < REMOVAL_PASSES; pass++) {
      const items = await this.deps.store.memberItems(guildId, memberId);
      const pending = items.filter(item => item.candidateFileId || item.referenceIds.length || (item.status !== 'assigned' && item.status !== 'cancelled'));
      if (pending.length === 0) return ok({ items, candidates });
      for (const item of pending) {
        const updated = await this.deps.store.updateItem(
          guildId,
          item.id,
          { statuses: [item.status], attempt: item.attempt },
          { status: item.status === 'assigned' ? 'assigned' : 'cancelled', candidateFileId: null, referenceIds: [], submissionId: null, error: 'Photos du membre supprimées' },
        );
        if (updated && item.candidateFileId) candidates.push(item.candidateFileId);
      }
    }
    await this.deps.store.removeFiles(guildId, candidates);
    return fail(409, 'Des illustrations de ce membre changeaient pendant le retrait : relance la suppression');
  }

  private async cardsShowing(guildId: string, items: readonly TcgIllustrationItemRecord[]): Promise<TcgIllustrationCardToReview[]> {
    const shown: TcgIllustrationCardToReview[] = [];
    for (const { cardId, assetId } of items.flatMap(item => item.assignedCards)) {
      if (shown.some(card => card.cardId === cardId)) continue;
      const card = await this.deps.cards.findCard(guildId, cardId);
      if (!card || card.imageAssetId !== assetId) continue;
      const set = await this.deps.cards.findSet(guildId, card.setId);
      shown.push({ cardId, label: `${set ? `${set.code} ` : ''}#${card.number} ${card.title}` });
    }
    return shown;
  }

  async estimate(guildId: string, input: unknown): Promise<Result<TcgIllustrationEstimate>> {
    const planned = await this.plan(guildId, input);
    return planned.ok === false ? planned : ok(planned.data.estimate);
  }

  async createLot(guildId: string, adminId: string, input: unknown): Promise<Result<TcgIllustrationLotView>> {
    const raw = (input ?? {}) as Record<string, unknown>;
    if (!isTcgRequestId(raw.requestId)) return fail(400, 'Clé de requête invalide');
    if (raw.confirm !== true) return fail(400, 'Confirmation de la dépense requise');
    if (!this.deps.provider.status.ready) return fail(503, 'Aucun fournisseur d’illustrations configuré (GEMINI_API_KEY ou TCG_ILLUSTRATION_PROVIDER)');
    const planned = await this.plan(guildId, raw.plan);
    if (planned.ok === false) return planned;
    const { plan, estimate, items, context } = planned.data;
    if (!sameUsd(raw.expectedTotalUsd, estimate.totalUsd))
      return fail(409, `Le coût estimé a changé : ${usd(estimate.totalUsd)} au lieu de ${usd(Number(raw.expectedTotalUsd) || 0)}. Relance l’estimation avant de confirmer.`);
    const { lot } = await this.deps.store.insertLot({
      guildId,
      requestId: raw.requestId,
      kind: plan.kind,
      plan,
      estimate,
      createdBy: adminId,
      createdAt: this.deps.now(),
      cancelledAt: null,
    });
    await this.deps.store.insertItems(items.map(item => this.newItem(guildId, lot.id, item, context)));
    return ok(await this.lotView(guildId, lot));
  }

  async lot(guildId: string, lotId: string): Promise<Result<TcgIllustrationLotView>> {
    const lot = await this.deps.store.lot(guildId, lotId);
    return lot ? ok(await this.lotView(guildId, lot)) : fail(404, 'Lot introuvable');
  }

  async cancelLot(guildId: string, lotId: string): Promise<Result<TcgIllustrationLotView>> {
    const lot = await this.deps.store.lot(guildId, lotId);
    if (!lot) return fail(404, 'Lot introuvable');
    const now = this.deps.now();
    await this.deps.store.markLotCancelled(guildId, lotId, now);
    for (const submission of await this.deps.store.lotSubmissions(guildId, lotId)) {
      if (submission.state !== 'creating' && submission.state !== 'submitted') continue;
      if (!(await this.deps.store.updateSubmission(submission.id, { state: 'cancelling', nextPollAt: now }, ['creating', 'submitted']))) continue;
      if (submission.leaseUntil <= now) await cancelIllustrationSubmission(this.deps, { ...submission, state: 'cancelling' });
    }
    for (const item of await this.deps.store.items(guildId, [lotId]))
      if (IN_FLIGHT.includes(item.status)) await this.deps.store.updateItem(guildId, item.id, { statuses: IN_FLIGHT, attempt: item.attempt }, { status: 'cancelled', submissionId: null });
    return ok(await this.lotView(guildId, (await this.deps.store.lot(guildId, lotId))!));
  }

  async review(guildId: string, itemId: string, decision: unknown): Promise<Result<TcgIllustrationItemView>> {
    if (decision !== 'approve' && decision !== 'reject') return fail(400, 'Décision inconnue');
    const item = await this.deps.store.item(guildId, itemId);
    if (!item) return fail(404, 'Illustration introuvable');
    if (!REVIEWABLE.includes(item.status) || !item.candidateFileId) return fail(409, 'Cette illustration n’est pas à valider');
    if (!(await this.memberStillConsents(guildId, item))) return fail(409, CONSENT_WITHDRAWN);
    const updated = await this.deps.store.updateItem(guildId, itemId, { statuses: REVIEWABLE, attempt: item.attempt }, { status: decision === 'approve' ? 'approved' : 'rejected' });
    return updated ? ok(await this.itemView(guildId, updated)) : fail(409, 'L’illustration a changé entre-temps : recharge le lot');
  }

  async regenerate(guildId: string, itemId: string, input: unknown): Promise<Result<TcgIllustrationItemView>> {
    const raw = (input ?? {}) as Record<string, unknown>;
    if (raw.confirm !== true) return fail(400, 'Confirmation de la dépense requise');
    if (!this.deps.provider.status.ready) return fail(503, 'Aucun fournisseur d’illustrations configuré');
    const item = await this.deps.store.item(guildId, itemId);
    if (!item) return fail(404, 'Illustration introuvable');
    if (item.attempt === Number(raw.attempt) + 1 && IN_FLIGHT.includes(item.status)) return ok(await this.itemView(guildId, item));
    if (item.attempt !== raw.attempt) return fail(409, 'L’illustration a changé entre-temps : recharge le lot');
    if (!REGENERABLE.includes(item.status)) return fail(409, 'Cette illustration ne peut pas être régénérée');
    if (await this.lotCancelled(guildId, item)) return fail(409, LOT_CANCELLED);
    const context = await this.context(guildId);
    const error = this.itemError(item, context);
    if (error) return fail(400, error);
    const fresh = this.newItem(guildId, item.lotId, item, context);
    const cost = await this.regenerationCost(guildId, item, fresh.referenceIds.length, context);
    if (!sameUsd(raw.expectedUsd, cost.totalUsd)) return fail(409, `Le coût estimé a changé : ${usd(cost.totalUsd)}. Relance l’estimation avant de confirmer.`);
    const updated = await this.deps.store.updateItem(
      guildId,
      itemId,
      { statuses: REGENERABLE, attempt: item.attempt },
      { attempt: item.attempt + 1, status: 'queued', submissionId: null, error: null, prompt: fresh.prompt, referenceIds: fresh.referenceIds, assignment: null },
    );
    if (updated) return ok(await this.itemView(guildId, updated));
    const current = await this.deps.store.item(guildId, itemId);
    return current && current.attempt === item.attempt + 1 ? ok(await this.itemView(guildId, current)) : fail(409, 'L’illustration a changé entre-temps : recharge le lot');
  }

  async regenerationEstimate(guildId: string, itemId: string): Promise<Result<TcgIllustrationEstimate>> {
    const item = await this.deps.store.item(guildId, itemId);
    if (!item) return fail(404, 'Illustration introuvable');
    if (await this.lotCancelled(guildId, item)) return fail(409, LOT_CANCELLED);
    const context = await this.context(guildId);
    const error = this.itemError(item, context);
    if (error) return fail(400, error);
    const references = this.newItem(guildId, item.lotId, item, context).referenceIds.length;
    return ok(await this.regenerationCost(guildId, item, references, context));
  }

  private async memberStillConsents(guildId: string, item: TcgIllustrationItemRecord) {
    if (!item.memberId) return true;
    const subject = await this.deps.store.subject(guildId, item.memberId);
    return subject?.consent.version === TCG_ILLUSTRATION_CONSENT_VERSION;
  }

  private async lotCancelled(guildId: string, item: TcgIllustrationItemRecord) {
    return Boolean((await this.deps.store.lot(guildId, item.lotId))?.cancelledAt);
  }

  /** Une image régénérée repart dans le lot d'origine, donc avec son modèle, sa taille et son tarif figés. */
  private async regenerationCost(guildId: string, item: TcgIllustrationItemRecord, referenceImages: number, context: PlanContext): Promise<TcgIllustrationEstimate> {
    const lot = await this.deps.store.lot(guildId, item.lotId);
    const generation = lot ? { ...context.studio.generation, model: lot.estimate.model, imageSize: lot.estimate.imageSize, pricing: lot.estimate.pricing } : context.studio.generation;
    return estimateIllustrationItems([{ referenceImages }], 1, generation, this.deps.provider.status.billable);
  }

  /** Pose l'illustration sur la carte sans toucher au statut de la série : rien n'est publié par cette action. */
  async assign(guildId: string, itemId: string, input: unknown): Promise<Result<TcgIllustrationAssignResult>> {
    const raw = (input ?? {}) as Record<string, unknown>;
    if (typeof raw.cardId !== 'string') return fail(400, 'Carte à illustrer obligatoire');
    const item = await this.deps.store.item(guildId, itemId);
    if (!item) return fail(404, 'Illustration introuvable');
    if ((item.status !== 'approved' && item.status !== 'assigned') || !item.candidateFileId) return fail(409, 'Valide d’abord cette illustration');
    if (!(await this.memberStillConsents(guildId, item))) return fail(409, CONSENT_WITHDRAWN);
    const card = await this.deps.cards.findCard(guildId, raw.cardId);
    if (!card) return fail(404, 'Carte introuvable');
    const set = await this.deps.cards.findSet(guildId, card.setId);
    if (set && set.status !== 'draft' && raw.confirmLive !== true)
      return fail(409, `La série ${set.code} est déjà publiée : l’illustration remplacerait tout de suite celle que voient les joueurs. Confirme pour continuer.`);
    if (item.status === 'assigned' && item.assignment?.done && item.assignment.cardId === card.id && card.imageAssetId === item.assignment.assetId)
      return ok(await this.assignResult(guildId, item, card.id, item.assignment.assetId));
    const assetId = await this.assetFor(guildId, item, card.id);
    if (assetId.ok === false) return assetId;
    const pending = await this.deps.store.updateItem(
      guildId,
      itemId,
      { statuses: ['approved', 'assigned'], attempt: item.attempt },
      { assignment: { cardId: card.id, assetId: assetId.data, done: false } },
    );
    if (!pending) return fail(409, 'L’illustration a changé entre-temps : recharge le lot');
    await this.deps.store.recordAssignedCard(guildId, itemId, { cardId: card.id, assetId: assetId.data });
    const previousAssetId = card.imageAssetId;
    const updatedCard = await this.deps.cards.setCardImage(guildId, card.id, assetId.data);
    if (updatedCard.ok === false) return updatedCard;
    const done = await this.deps.store.updateItem(
      guildId,
      itemId,
      { statuses: ['approved', 'assigned'], attempt: item.attempt },
      { status: 'assigned', assignment: { cardId: card.id, assetId: assetId.data, done: true } },
    );
    const consents = await this.memberStillConsents(guildId, item);
    if (!done?.candidateFileId || !consents) {
      await this.undoCardImage(guildId, card.id, assetId.data, previousAssetId);
      return fail(409, consents ? 'L’illustration a changé entre-temps : recharge le lot' : CONSENT_WITHDRAWN);
    }
    return ok(await this.assignResult(guildId, done, card.id, assetId.data));
  }

  /** Le retrait du membre (ou une régénération) a gagné la course pendant la pose : la carte retrouve son image d'avant, ou aucune si elle a disparu. */
  private async undoCardImage(guildId: string, cardId: string, assetId: string, previousAssetId: string | null): Promise<void> {
    const current = await this.deps.cards.findCard(guildId, cardId);
    if (current?.imageAssetId !== assetId) return;
    const previous = previousAssetId && (await this.deps.cards.assetExists(guildId, previousAssetId)) ? previousAssetId : null;
    await this.deps.cards.setCardImage(guildId, cardId, previous);
  }

  async file(guildId: string, fileId: string) {
    return this.deps.store.readFile(guildId, fileId);
  }

  private async assetFor(guildId: string, item: TcgIllustrationItemRecord, cardId: string): Promise<Result<string>> {
    const previous = item.assignment;
    if (previous && previous.cardId === cardId && (await this.deps.cards.assetExists(guildId, previous.assetId))) return ok(previous.assetId);
    const candidate = await this.deps.store.readFile(guildId, item.candidateFileId!);
    if (!candidate) return fail(410, 'Le fichier de l’illustration a disparu : régénère-la');
    const converted = await this.deps.images.toCardAsset(candidate.data);
    if (converted.ok === false) return converted;
    const uploaded = await this.deps.cards.uploadImage(guildId, converted.image.data);
    return uploaded.ok === false ? uploaded : ok(uploaded.data.id);
  }

  private async assignResult(guildId: string, item: TcgIllustrationItemRecord, cardId: string, assetId: string): Promise<TcgIllustrationAssignResult> {
    return { item: await this.itemView(guildId, item), cardId, assetId, imageUrl: tcgAssetUrl(assetId) };
  }

  private async context(guildId: string): Promise<PlanContext> {
    const [studio, subjects] = await Promise.all([this.studio(guildId), this.deps.store.subjects(guildId)]);
    return { studio, subjects: new Map(subjects.map(subject => [subject.memberId, subject])) };
  }

  private async plan(guildId: string, input: unknown): Promise<Result<{ plan: TcgIllustrationPlan; estimate: TcgIllustrationEstimate; items: TcgIllustrationPlannedItem[]; context: PlanContext }>> {
    const fields = illustrationPlanFields(input);
    if (fields.ok === false) return fail(400, fields.error);
    const plan = fields.value;
    const context = await this.context(guildId);
    const { generation } = context.studio;
    const expanded = expandIllustrationPlan(plan, generation);
    if ('error' in expanded) return fail(400, expanded.error);
    const { items, combinations } = expanded;
    const error = items.map(item => this.itemError(item, context)).find(Boolean);
    if (error) return fail(400, error);
    const references = items.map(item => ({ referenceImages: this.referenceIds(item, context).length }));
    return ok({ plan, estimate: estimateIllustrationItems(references, combinations, generation, this.deps.provider.status.billable), items, context });
  }

  private itemError(item: Pick<TcgIllustrationPlannedItem, 'memberId' | 'sceneId' | 'outfitId' | 'settingId'>, { studio, subjects }: PlanContext): string | null {
    const { catalog } = studio;
    if (!enabledEntry(catalog.scenes, item.sceneId)) return `Scène inconnue ou désactivée : ${item.sceneId}`;
    if (item.outfitId && !enabledEntry(catalog.outfits, item.outfitId)) return `Tenue inconnue ou désactivée : ${item.outfitId}`;
    if (item.settingId && !enabledEntry(catalog.settings, item.settingId)) return `Décor inconnu ou désactivé : ${item.settingId}`;
    if (item.memberId) {
      const subject = subjects.get(item.memberId);
      if (!subject || subject.consent.version !== TCG_ILLUSTRATION_CONSENT_VERSION) return 'Un membre choisi n’a pas de consentement confirmé';
      if (subject.photoIds.length === 0) return `${subject.displayName} n’a aucune photo importée`;
    }
    return null;
  }

  private referenceIds(item: Pick<TcgIllustrationPlannedItem, 'memberId'>, { studio, subjects }: PlanContext): string[] {
    const photos = item.memberId ? (subjects.get(item.memberId)?.photoIds ?? []) : [];
    return [...photos.slice(0, TCG_ILLUSTRATION_PHOTOS_PER_MEMBER), ...studio.styleReferenceIds.slice(0, TCG_ILLUSTRATION_STYLE_REFERENCES)];
  }

  private newItem(guildId: string, lotId: string, item: TcgIllustrationPlannedItem, context: PlanContext): TcgIllustrationNewItem {
    const { catalog } = context.studio;
    const subject = item.memberId ? context.subjects.get(item.memberId)! : null;
    const referenceIds = this.referenceIds(item, context);
    const photoCount = referenceIds.length - Math.min(context.studio.styleReferenceIds.length, TCG_ILLUSTRATION_STYLE_REFERENCES);
    const prompt = buildIllustrationPrompt({
      catalog,
      scene: enabledEntry(catalog.scenes, item.sceneId)!,
      outfit: item.outfitId ? enabledEntry(catalog.outfits, item.outfitId) : null,
      setting: item.settingId ? enabledEntry(catalog.settings, item.settingId) : null,
      rarity: item.rarity,
      framing: item.framing,
      member: subject ? { photoCount } : null,
      styleReferenceCount: referenceIds.length - photoCount,
      variant: item.variant,
    });
    return {
      guildId,
      lotId,
      key: item.key,
      memberId: item.memberId,
      memberName: subject?.displayName ?? null,
      sceneId: item.sceneId,
      outfitId: item.outfitId,
      settingId: item.settingId,
      rarity: item.rarity,
      framing: item.framing,
      variant: item.variant,
      attempt: 1,
      status: 'queued',
      prompt,
      referenceIds,
      submissionId: null,
      candidateFileId: null,
      error: null,
      costUsd: 0,
      assignment: null,
      assignedCards: [],
    };
  }

  private subjectView(subject: TcgIllustrationSubjectRecord, photos: TcgIllustrationFileView[]): TcgIllustrationSubjectView {
    return {
      memberId: subject.memberId,
      displayName: subject.displayName,
      consent: { version: subject.consent.version, confirmedBy: subject.consent.confirmedBy, confirmedAt: subject.consent.confirmedAt.toISOString() },
      photos,
    };
  }

  private async lotSummaries(guildId: string, lots: TcgIllustrationLotRecord[]): Promise<TcgIllustrationLotSummary[]> {
    const items = await this.deps.store.items(guildId, lots.map(lot => lot.id));
    return lots.map(lot => lotSummary(lot, items.filter(item => item.lotId === lot.id)));
  }

  private async lotView(guildId: string, lot: TcgIllustrationLotRecord): Promise<TcgIllustrationLotView> {
    const [items, submissions] = await Promise.all([this.deps.store.items(guildId, [lot.id]), lot.cancelledAt ? this.deps.store.lotSubmissions(guildId, lot.id) : []]);
    const files = new Map((await this.deps.store.files(guildId, items.flatMap(item => (item.candidateFileId ? [item.candidateFileId] : [])))).map(file => [file.id, file]));
    const remoteCancel = submissions.some(submission => submission.state === 'cancelling')
      ? 'pending'
      : submissions.some(submission => submission.state === 'cancelled' && submission.error?.startsWith(TCG_ILLUSTRATION_CANCEL_UNCONFIRMED))
        ? 'unconfirmed'
        : null;
    return { lot: lotSummary(lot, items), items: items.map(item => itemView(item, files)), remoteCancel };
  }

  private async itemView(guildId: string, item: TcgIllustrationItemRecord): Promise<TcgIllustrationItemView> {
    const files = item.candidateFileId ? await this.deps.store.files(guildId, [item.candidateFileId]) : [];
    return itemView(item, new Map(files.map(file => [file.id, file])));
  }
}

const enabledEntry = (entries: TcgIllustrationEntry[], id: string) => entries.find(entry => entry.id === id && entry.enabled) ?? null;

function lotSummary(lot: TcgIllustrationLotRecord, items: TcgIllustrationItemRecord[]): TcgIllustrationLotSummary {
  const counts = emptyCounts();
  for (const item of items) counts[item.status]++;
  const status = lot.cancelledAt ? 'cancelled' : counts.queued + counts.submitted > 0 ? 'running' : counts.ready > 0 ? 'review' : 'done';
  return {
    id: lot.id,
    kind: lot.kind,
    status,
    createdBy: lot.createdBy,
    createdAt: lot.createdAt.toISOString(),
    estimate: lot.estimate,
    spentUsd: roundUsd(items.reduce((sum, item) => sum + item.costUsd, 0)),
    counts,
  };
}

function itemView(item: TcgIllustrationItemRecord, files: Map<string, TcgIllustrationFileRecord>): TcgIllustrationItemView {
  const candidate = item.candidateFileId ? files.get(item.candidateFileId) : undefined;
  return {
    id: item.id,
    lotId: item.lotId,
    memberId: item.memberId,
    memberName: item.memberName,
    sceneId: item.sceneId,
    outfitId: item.outfitId,
    settingId: item.settingId,
    rarity: item.rarity,
    framing: item.framing,
    variant: item.variant,
    attempt: item.attempt,
    status: item.status,
    prompt: item.prompt,
    candidate: candidate ? fileView(candidate) : null,
    error: item.error,
    costUsd: item.costUsd,
    assignedCardId: item.assignment?.done ? item.assignment.cardId : null,
    updatedAt: item.updatedAt.toISOString(),
  };
}
