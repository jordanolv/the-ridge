import type {
  TcgIllustrationFileRecord,
  TcgIllustrationItemRecord,
  TcgIllustrationLotRecord,
  TcgIllustrationStore,
  TcgIllustrationStudioRecord,
  TcgIllustrationSubjectRecord,
  TcgIllustrationSubmissionRecord,
} from '../services/tcg-illustration.store';
import type { TcgIllustrationBatchStatus, TcgIllustrationProvider, TcgIllustrationRequest } from '../services/tcg-illustration.provider';
import { TcgIllustrationProviderError } from '../services/tcg-illustration.provider';
import type { TcgIllustrationImages } from '../services/tcg-illustration.images';
import type { TcgIllustrationCards } from '../services/tcg-illustration-studio.service';
import type { TcgCardView, TcgSetView } from '../tcg.types';
import { tcgAssetUrl } from '../tcg.types';

const clone = <T>(value: T): T => structuredClone(value);

/** Une photo de référence fictive : quelques octets PNG, jamais une vraie photo. */
export const FAKE_PHOTO = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from('photo-fictive')]);

let ids = 0;
const nextId = () => (++ids).toString(16).padStart(24, '0');

export class MemoryTcgIllustrationStore implements TcgIllustrationStore {
  studios = new Map<string, TcgIllustrationStudioRecord>();
  subjectRows: (TcgIllustrationSubjectRecord & { guildId: string })[] = [];
  fileRows: (TcgIllustrationFileRecord & { guildId: string; data: Buffer })[] = [];
  lotRows: TcgIllustrationLotRecord[] = [];
  itemRows: TcgIllustrationItemRecord[] = [];
  submissionRows: TcgIllustrationSubmissionRecord[] = [];

  constructor(private readonly now: () => Date = () => new Date()) {}

  private studioOf(guildId: string): TcgIllustrationStudioRecord | undefined {
    return this.studios.get(guildId);
  }

  async studio(guildId: string) {
    const studio = this.studioOf(guildId);
    return studio ? clone(studio) : null;
  }

  async saveStudio(guildId: string, fields: Pick<TcgIllustrationStudioRecord, 'catalog' | 'generation'>) {
    this.studios.set(guildId, { styleReferenceIds: this.studioOf(guildId)?.styleReferenceIds ?? [], ...clone(fields) });
  }

  async addStyleReference(guildId: string, fileId: string, max: number) {
    const studio = this.studioOf(guildId);
    if (!studio) throw new Error('studio absent : la fausse base attend saveStudio avant');
    if (studio.styleReferenceIds.length >= max) return false;
    studio.styleReferenceIds.push(fileId);
    return true;
  }

  async removeStyleReference(guildId: string, fileId: string) {
    const studio = this.studioOf(guildId);
    if (!studio?.styleReferenceIds.includes(fileId)) return false;
    studio.styleReferenceIds = studio.styleReferenceIds.filter(id => id !== fileId);
    return true;
  }

  async subjects(guildId: string) {
    return clone(this.subjectRows.filter(row => row.guildId === guildId)).map(({ guildId: _guild, ...subject }) => subject);
  }

  async subject(guildId: string, memberId: string) {
    return (await this.subjects(guildId)).find(subject => subject.memberId === memberId) ?? null;
  }

  async saveConsent(guildId: string, memberId: string, displayName: string, consent: TcgIllustrationSubjectRecord['consent']) {
    const row = this.subjectRows.find(candidate => candidate.guildId === guildId && candidate.memberId === memberId);
    if (row) Object.assign(row, { displayName, consent });
    else this.subjectRows.push({ guildId, memberId, displayName, consent, photoIds: [] });
    return (await this.subject(guildId, memberId))!;
  }

  async addPhoto(guildId: string, memberId: string, fileId: string, max: number) {
    const row = this.subjectRows.find(candidate => candidate.guildId === guildId && candidate.memberId === memberId);
    if (!row || row.photoIds.length >= max) return false;
    row.photoIds.push(fileId);
    return true;
  }

  async removePhoto(guildId: string, memberId: string, fileId: string) {
    const row = this.subjectRows.find(candidate => candidate.guildId === guildId && candidate.memberId === memberId);
    if (!row?.photoIds.includes(fileId)) return false;
    row.photoIds = row.photoIds.filter(id => id !== fileId);
    return true;
  }

  async removeSubject(guildId: string, memberId: string) {
    const subject = await this.subject(guildId, memberId);
    this.subjectRows = this.subjectRows.filter(row => !(row.guildId === guildId && row.memberId === memberId));
    return subject;
  }

  async saveFile(guildId: string, file: Parameters<TcgIllustrationStore['saveFile']>[1]) {
    const existing = file.kind === 'candidate' ? this.fileRows.find(row => row.guildId === guildId && row.kind === 'candidate' && row.ownerKey === file.ownerKey) : undefined;
    if (existing) return this.recordOf(existing);
    const row = { guildId, id: nextId(), byteSize: file.data.length, createdAt: this.now(), ...file };
    this.fileRows.push(row);
    return this.recordOf(row);
  }

  private recordOf({ guildId: _guild, data: _data, ...record }: TcgIllustrationFileRecord & { guildId: string; data: Buffer }): TcgIllustrationFileRecord {
    return clone(record);
  }

  async files(guildId: string, fileIds: readonly string[]) {
    return this.fileRows.filter(row => row.guildId === guildId && fileIds.includes(row.id)).map(row => this.recordOf(row));
  }

  async readFile(guildId: string, id: string) {
    const row = this.fileRows.find(candidate => candidate.guildId === guildId && candidate.id === id);
    return row ? { file: this.recordOf(row), data: Buffer.from(row.data) } : null;
  }

  async removeFiles(guildId: string, fileIds: readonly string[]) {
    this.fileRows = this.fileRows.filter(row => !(row.guildId === guildId && fileIds.includes(row.id)));
  }

  async insertLot(lot: Omit<TcgIllustrationLotRecord, 'id'>) {
    const existing = this.lotRows.find(row => row.guildId === lot.guildId && row.requestId === lot.requestId);
    if (existing) return { lot: clone(existing), created: false };
    const row = { id: nextId(), ...clone(lot) };
    this.lotRows.push(row);
    return { lot: clone(row), created: true };
  }

  async insertItems(items: Parameters<TcgIllustrationStore['insertItems']>[0]) {
    for (const item of items)
      if (!this.itemRows.some(row => row.lotId === item.lotId && row.key === item.key)) this.itemRows.push({ id: nextId(), updatedAt: this.now(), ...clone(item) });
  }

  async lots(guildId: string, limit: number) {
    return clone(this.lotRows.filter(row => row.guildId === guildId).reverse().slice(0, limit));
  }

  async lot(guildId: string, lotId: string) {
    const row = this.lotRows.find(candidate => candidate.guildId === guildId && candidate.id === lotId);
    return row ? clone(row) : null;
  }

  async markLotCancelled(guildId: string, lotId: string, at: Date) {
    const row = this.lotRows.find(candidate => candidate.guildId === guildId && candidate.id === lotId);
    if (row && !row.cancelledAt) row.cancelledAt = at;
  }

  async items(guildId: string, lotIds: readonly string[]) {
    return clone(this.itemRows.filter(row => row.guildId === guildId && lotIds.includes(row.lotId)));
  }

  async item(guildId: string, itemId: string) {
    const row = this.itemRows.find(candidate => candidate.guildId === guildId && candidate.id === itemId);
    return row ? clone(row) : null;
  }

  async memberItems(guildId: string, memberId: string) {
    return clone(this.itemRows.filter(row => row.guildId === guildId && row.memberId === memberId));
  }

  async updateItem(guildId: string, itemId: string, expected: Parameters<TcgIllustrationStore['updateItem']>[2], patch: Parameters<TcgIllustrationStore['updateItem']>[3]) {
    const row = this.itemRows.find(candidate => candidate.guildId === guildId && candidate.id === itemId);
    if (!row || !expected.statuses.includes(row.status)) return null;
    if (expected.attempt !== undefined && row.attempt !== expected.attempt) return null;
    if (expected.submissionId !== undefined && row.submissionId !== expected.submissionId) return null;
    Object.assign(row, clone(patch), { updatedAt: this.now() });
    return clone(row);
  }

  async recordAssignedCard(guildId: string, itemId: string, card: { cardId: string; assetId: string }) {
    const row = this.itemRows.find(candidate => candidate.guildId === guildId && candidate.id === itemId);
    if (row && !row.assignedCards.some(known => known.cardId === card.cardId && known.assetId === card.assetId)) row.assignedCards.push({ ...card });
  }

  async queuedItems(limit: number) {
    return clone(this.itemRows.filter(row => row.status === 'queued' && !row.submissionId).slice(0, limit));
  }

  async claimItems(refs: readonly { itemId: string; attempt: number }[], submissionId: string) {
    const claimed: TcgIllustrationItemRecord[] = [];
    for (const ref of refs) {
      const row = this.itemRows.find(candidate => candidate.id === ref.itemId && candidate.attempt === ref.attempt && candidate.status === 'queued' && !candidate.submissionId);
      if (!row) continue;
      Object.assign(row, { status: 'submitted', submissionId, updatedAt: this.now() });
      claimed.push(clone(row));
    }
    return claimed;
  }

  async submissionItems(submissionId: string) {
    return clone(this.itemRows.filter(row => row.submissionId === submissionId && row.status === 'submitted'));
  }

  async insertSubmission(submission: TcgIllustrationSubmissionRecord) {
    this.submissionRows.push(clone(submission));
  }

  private due(row: TcgIllustrationSubmissionRecord, now: Date) {
    if (row.leaseUntil > now) return false;
    return row.state === 'creating' || ((row.state === 'submitted' || row.state === 'cancelling') && row.nextPollAt <= now);
  }

  async submissionsDue(now: Date, limit: number) {
    return clone(this.submissionRows.filter(row => this.due(row, now)).slice(0, limit));
  }

  async lotSubmissions(guildId: string, lotId: string) {
    return clone(this.submissionRows.filter(row => row.guildId === guildId && row.lotId === lotId));
  }

  async takeSubmission(id: string, now: Date, leaseUntil: Date) {
    const row = this.submissionRows.find(candidate => candidate.id === id);
    if (!row || !this.due(row, now)) return null;
    row.leaseUntil = leaseUntil;
    return clone(row);
  }

  async updateSubmission(id: string, patch: Parameters<TcgIllustrationStore['updateSubmission']>[1], states?: Parameters<TcgIllustrationStore['updateSubmission']>[2]) {
    const row = this.submissionRows.find(candidate => candidate.id === id);
    if (!row || (states && !states.includes(row.state))) return false;
    Object.assign(row, clone(patch));
    return true;
  }
}

export type FakeOutcome = { kind: 'image' } | { kind: 'error'; message: string };

/** Fournisseur factice des tests : enregistre chaque appel, ne touche jamais au réseau. */
export class FakeIllustrationProvider implements TcgIllustrationProvider {
  status = { name: 'gemini' as const, ready: true, billable: true };
  created: { displayName: string; model: string; requests: TcgIllustrationRequest[] }[] = [];
  batches = new Map<string, { displayName: string; requests: TcgIllustrationRequest[]; state: TcgIllustrationBatchStatus['state'] }>();
  outcomes = new Map<string, FakeOutcome>();
  cancelled: string[] = [];
  failNextCreate: TcgIllustrationProviderError | null = null;
  loseNextCreateResponse = false;
  failNextCancel: TcgIllustrationProviderError | null = null;
  /** Joué pendant la création, avant que le lot soit visible et avant la réponse : simule ce qui arrive pendant que Google répond. */
  duringCreate: (() => Promise<void>) | null = null;

  async createBatch(input: Parameters<TcgIllustrationProvider['createBatch']>[0]) {
    if (this.failNextCreate) {
      const error = this.failNextCreate;
      this.failNextCreate = null;
      throw error;
    }
    this.created.push(clone(input));
    const name = `batches/fake-${this.created.length}`;
    const during = this.duringCreate;
    this.duringCreate = null;
    await during?.();
    this.batches.set(name, { displayName: input.displayName, requests: input.requests, state: 'running' });
    if (this.loseNextCreateResponse) {
      this.loseNextCreateResponse = false;
      throw new TcgIllustrationProviderError('connexion coupée', null);
    }
    return { name };
  }

  async findBatch(displayName: string) {
    for (const [name, batch] of this.batches) if (batch.displayName === displayName) return name;
    return null;
  }

  finish(name: string, state: TcgIllustrationBatchStatus['state'] = 'succeeded') {
    this.batches.get(name)!.state = state;
  }

  async getBatch(name: string, keys: readonly string[]): Promise<TcgIllustrationBatchStatus> {
    const batch = this.batches.get(name);
    if (!batch) return { state: 'failed', results: null, error: 'inconnu' };
    if (batch.state !== 'succeeded') return { state: batch.state, results: null, error: batch.state === 'failed' ? 'refus du fournisseur' : null };
    return {
      state: 'succeeded',
      error: null,
      results: keys.map(key => {
        const outcome = [...this.outcomes].find(([needle]) => key.includes(needle))?.[1] ?? { kind: 'image' };
        return outcome.kind === 'image'
          ? { key, image: { data: Buffer.from(`image:${key}`), contentType: 'image/png' }, error: null, usage: { promptTokens: 1000, imageTokens: 1120, textTokens: 500 } }
          : { key, image: null, error: outcome.message, usage: null };
      }),
    };
  }

  async cancelBatch(name: string) {
    if (this.failNextCancel) {
      const error = this.failNextCancel;
      this.failNextCancel = null;
      throw error;
    }
    this.cancelled.push(name);
    const batch = this.batches.get(name);
    if (batch) batch.state = 'cancelled';
  }
}

/** Images factices : pas de décodage, la taille annoncée suffit aux tests. */
export const fakeIllustrationImages: TcgIllustrationImages = {
  async normalizeReference(data) {
    if (!data?.length) return { ok: false, status: 400, error: 'Fichier vide' };
    if (data.subarray(0, 4).toString('latin1') === '<svg') return { ok: false, status: 415, error: 'Image illisible' };
    return { ok: true, image: { data: Buffer.concat([Buffer.from('normalise:'), data]), contentType: 'image/jpeg', width: 800, height: 600 } };
  },
  async inspect(data) {
    return { ok: true, image: { data, contentType: 'image/png', width: 832, height: 1248 } };
  },
  async toCardAsset(data) {
    return { ok: true, image: { data: Buffer.concat([Buffer.from('webp:'), data]), contentType: 'image/webp', width: 832, height: 1248 } };
  },
};

export class MemoryIllustrationCards implements TcgIllustrationCards {
  sets: TcgSetView[] = [];
  cards: TcgCardView[] = [];
  assets = new Map<string, Buffer>();
  uploads = 0;

  async findCard(_guildId: string, cardId: string) {
    return this.cards.find(card => card.id === cardId) ?? null;
  }

  async findSet(_guildId: string, setId: string) {
    return this.sets.find(set => set.id === setId) ?? null;
  }

  async uploadImage(_guildId: string, data: Buffer) {
    const id = nextId();
    this.uploads++;
    this.assets.set(id, data);
    return { ok: true as const, data: { id, url: tcgAssetUrl(id), contentType: 'image/webp' as const, byteSize: data.length } };
  }

  async setCardImage(_guildId: string, cardId: string, assetId: string | null) {
    const card = this.cards.find(candidate => candidate.id === cardId);
    if (!card) return { ok: false as const, status: 404, error: 'Carte introuvable' };
    Object.assign(card, { imageAssetId: assetId, imageUrl: assetId ? tcgAssetUrl(assetId) : null });
    return { ok: true as const, data: clone(card) };
  }

  async assetExists(_guildId: string, assetId: string) {
    return this.assets.has(assetId);
  }
}
