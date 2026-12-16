import {
  ChallengeDiscordGateway,
  ChallengeDiscordLinks,
  ChallengeMutable,
  ChallengeRecord,
  ChallengeStore,
  MessageRemoval,
  MessageView,
  NewProof,
  ProofRecord,
  ProofStatus,
  ProofStore,
} from '../challenge.types';
import { toMutable } from '../services/challenge-record';

export const pause = () => new Promise(resolve => setImmediate(resolve));
const clone = <T>(value: T): T => structuredClone(value);

export class MemoryChallenges implements ChallengeStore {
  rows = new Map<string, ChallengeRecord>();
  crashOnReplace: ((next: ChallengeMutable) => boolean) | null = null;
  private seq = 0;

  async create(input: ChallengeMutable) {
    await pause();
    const id = `c${++this.seq}`;
    const record: ChallengeRecord = {
      ...clone(toMutable(input)), id, kind: 'daily-relay', revision: 0, createdAt: new Date(),
      discord: { channelId: null, headerMessageId: null, threadId: null, headerSyncedRevision: 0, headerInvalidations: 0, lastError: null },
    };
    this.rows.set(id, record);
    return clone(record);
  }
  async get(id: string) { await pause(); const r = this.rows.get(id); return r ? clone(r) : null; }
  async findByThread(threadId: string) {
    await pause();
    const r = [...this.rows.values()].find(c => c.discord.threadId === threadId);
    return r ? clone(r) : null;
  }
  async list() { await pause(); return [...this.rows.values()].map(clone); }
  async listTracked() {
    await pause();
    return [...this.rows.values()].filter(c => ['publishing', 'published'].includes(c.status)
      || c.contributions.some(x => ['pending', 'failed'].includes(x.reward.status))
      || c.milestoneAwards.some(a => a.payouts.some(x => ['pending', 'failed'].includes(x.reward.status)))
      || (c.status === 'closed' && c.discord.headerSyncedRevision !== c.revision)).map(clone);
  }
  async replace(id: string, expectedRevision: number, next: ChallengeMutable) {
    await pause();
    const current = this.rows.get(id);
    if (!current || current.revision !== expectedRevision) return null;
    if (this.crashOnReplace?.(next)) {
      this.crashOnReplace = null;
      throw new Error('processus coupé avant l écriture');
    }
    const saved = { ...current, ...clone(toMutable(next)), revision: current.revision + 1 };
    this.rows.set(id, saved);
    return clone(saved);
  }
  async removeDraft(id: string) {
    await pause();
    const r = this.rows.get(id);
    if (!r || r.status !== 'draft' || r.discord.headerMessageId) return false;
    return this.rows.delete(id);
  }
  async patchDiscord(id: string, patch: Partial<ChallengeDiscordLinks>) {
    await pause();
    const r = this.rows.get(id);
    if (r) r.discord = { ...r.discord, ...clone(patch) };
  }
  async invalidateHeader(id: string) {
    await pause();
    const r = this.rows.get(id);
    if (r) r.discord = { ...r.discord, headerSyncedRevision: -1, headerInvalidations: (r.discord.headerInvalidations ?? 0) + 1 };
  }
  async confirmHeader(id: string, revision: number, seenInvalidations: number) {
    await pause();
    const r = this.rows.get(id);
    if (!r || (r.discord.headerInvalidations ?? 0) !== seenInvalidations) return false;
    r.discord = { ...r.discord, headerSyncedRevision: revision, lastError: null };
    return true;
  }
}

export class MemoryProofs implements ProofStore {
  rows = new Map<string, ProofRecord>();
  failTransitionTo: ProofStatus | null = null;
  insertGate: Promise<void> | null = null;
  holdTransitionTo: { status: ProofStatus; gate: Promise<void> } | null = null;
  private seq = 0;

  async insert(proof: NewProof) {
    await pause();
    if (this.insertGate) await this.insertGate;
    const existing = [...this.rows.values()].find(p => p.messageId === proof.messageId);
    if (existing) return { proof: clone(existing), created: false };
    const record = { ...clone(proof), id: `p${++this.seq}` };
    this.rows.set(record.id, record);
    return { proof: clone(record), created: true };
  }
  async get(id: string) { await pause(); const p = this.rows.get(id); return p ? clone(p) : null; }
  async listByChallenge(challengeId: string, statuses?: ProofStatus[]) {
    await pause();
    return [...this.rows.values()]
      .filter(p => p.challengeId === challengeId && (!statuses || statuses.includes(p.status)))
      .sort((a, b) => a.postedAt.getTime() - b.postedAt.getTime()).map(clone);
  }
  async listUnsyncedCards(challengeId: string) {
    return (await this.listByChallenge(challengeId)).filter(p => !p.cardSynced);
  }
  async transition(id: string, from: ProofStatus[], patch: Partial<ProofRecord>, lockToken?: string | null) {
    await pause();
    if (patch.status && patch.status === this.failTransitionTo) {
      this.failTransitionTo = null;
      throw new Error('crash simulé');
    }
    const hold = this.holdTransitionTo;
    if (hold && patch.status === hold.status) {
      this.holdTransitionTo = null;
      await hold.gate;
    }
    const p = this.rows.get(id);
    if (!p || !from.includes(p.status)) return null;
    if (lockToken !== undefined && p.lockToken !== lockToken) return null;
    Object.assign(p, clone(patch));
    return clone(p);
  }
  async patchCard(id: string, patch: Partial<ProofRecord>) {
    await pause();
    const p = this.rows.get(id);
    if (p) Object.assign(p, clone(patch));
  }
}

export interface FakeMessage { id: string; channelId: string; view: MessageView; replyTo?: string; edits: number }

export class FakeDiscord implements ChallengeDiscordGateway {
  channels = new Map<string, string>();
  messages = new Map<string, FakeMessage>();
  threads = new Map<string, string>();
  nonces = new Map<string, string>();
  down = false;
  holdNextEdit: Promise<void> | null = null;
  holdEditOf = new Map<string, Promise<void>>();
  manageMessages: boolean | null = true;
  deleted: string[] = [];
  deleteAttempts = 0;
  goneMessages = new Set<string>();
  notices: { channelId: string; text: string; ttlMs: number }[] = [];
  discussion: string | null = 'chan-general';
  private seq = 1000;

  constructor(existing: Record<string, string> = {}) {
    for (const [id, name] of Object.entries(existing)) this.channels.set(id, name);
  }
  private check() { if (this.down) throw new Error('Discord indisponible'); }
  async ensureChannel(preferredId: string | null) {
    await pause(); this.check();
    if (preferredId && this.channels.has(preferredId)) return preferredId;
    const found = [...this.channels.entries()].find(([, name]) => name.replace(/^.*┃/, '') === 'challenges');
    if (found) return found[0];
    const id = `chan${++this.seq}`;
    this.channels.set(id, 'challenges');
    return id;
  }
  async postMessage(channelId: string, view: MessageView, nonce: string, replyTo?: string) {
    await pause(); this.check();
    const known = this.nonces.get(nonce);
    if (known) return known;
    const id = String(++this.seq);
    this.nonces.set(nonce, id);
    this.messages.set(id, { id, channelId, view, replyTo, edits: 0 });
    return id;
  }
  async editMessage(_channelId: string, messageId: string, view: MessageView) {
    await pause(); this.check();
    const hold = this.holdNextEdit;
    this.holdNextEdit = null;
    if (hold) await hold;
    const held = this.holdEditOf.get(messageId);
    this.holdEditOf.delete(messageId);
    if (held) await held;
    const m = this.messages.get(messageId);
    if (!m) throw new Error('Unknown Message');
    m.view = view; m.edits++;
  }
  async startThread(channelId: string, messageId: string) {
    await pause(); this.check();
    const existing = this.threads.get(messageId);
    if (existing) return existing;
    const id = `thread${++this.seq}`;
    this.threads.set(messageId, id);
    this.channels.set(id, `fil de ${channelId}`);
    return id;
  }
  async canManageMessages() {
    await pause();
    return this.down ? null : this.manageMessages;
  }
  async deleteMessage(_channelId: string, messageId: string): Promise<MessageRemoval> {
    await pause(); this.check();
    if (!this.manageMessages) return 'forbidden';
    this.deleteAttempts++;
    if (this.goneMessages.has(messageId) || this.deleted.includes(messageId)) return 'gone';
    this.deleted.push(messageId);
    return 'deleted';
  }
  async postNotice(channelId: string, text: string, ttlMs: number) {
    await pause(); this.check();
    this.notices.push({ channelId, text, ttlMs });
  }
  async discussionChannelId() { await pause(); return this.discussion; }
  in(channelId: string) { return [...this.messages.values()].filter(m => m.channelId === channelId); }
  text(m: FakeMessage | undefined) { return m ? m.view.blocks.join('\n') : ''; }
}

export class FakeWallet {
  credits: { userId: string; amount: number; reason: string }[] = [];
  failing = new Set<string>();
  hang: Promise<void> | null = null;
  async credit(userId: string, amount: number, reason: string) {
    await pause();
    if (this.hang) await this.hang;
    if (this.failing.has(userId)) throw new Error('base indisponible');
    this.credits.push({ userId, amount, reason });
  }
  total(userId: string) { return this.credits.filter(c => c.userId === userId).reduce((s, c) => s + c.amount, 0); }
}
