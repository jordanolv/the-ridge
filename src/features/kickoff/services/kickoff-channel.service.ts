import {
  KickoffChannelGoneError,
  type KickoffAnnouncement,
  type KickoffAnnouncer,
  type KickoffChannelGateway,
  type KickoffChannelPatch,
  type KickoffChannelRecord,
  type KickoffChannelStore,
  type KickoffEditionRecord,
  type KickoffEditionStore,
  type KickoffSettingsStore,
} from '../kickoff.ports';
import type { KickoffAdminChannel, KickoffAdminSettings, KickoffEditionStatus } from '../kickoff.types';
import { awardsMessage, drawMessage, kickoffChannelName, stepMessages, trackerMessage, type KickoffMessage } from './kickoff-channel.views';
import { kickoffAnnouncement } from './kickoff.views';

export interface KickoffChannelDeps {
  store: KickoffChannelStore;
  editions: Pick<KickoffEditionStore, 'byId'>;
  settings: KickoffSettingsStore;
  gateway: KickoffChannelGateway<KickoffMessage>;
  now: () => Date;
  warn: (message: string) => Promise<void> | void;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const TERMINAL: readonly KickoffEditionStatus[] = ['finished', 'cancelled'];

const signatureOf = (message: KickoffMessage) => JSON.stringify(message.map(container => container.toJSON()));

export interface ChannelAnnouncement {
  key: string;
  message: KickoffMessage;
}

const chunked = (key: string, messages: readonly KickoffMessage[]): ChannelAnnouncement[] =>
  messages.map((message, index) => ({ key: index === 0 ? key : `${key}:${index + 1}`, message }));

export function channelAnnouncements(edition: KickoffEditionRecord): ChannelAnnouncement[] {
  const announcements: ChannelAnnouncement[] = [{ key: 'open', message: [kickoffAnnouncement('open', edition)] }];
  if (edition.rounds.length > 0) announcements.push({ key: 'draw', message: drawMessage(edition) });
  for (const round of edition.rounds.filter(candidate => candidate.resolved)) announcements.push(...chunked(`step:${round.index}`, stepMessages(edition, round.index)));
  if (edition.status === 'finished') announcements.push({ key: 'awards', message: awardsMessage(edition) });
  if (edition.status === 'cancelled') announcements.push({ key: 'cancelled', message: [kickoffAnnouncement('cancelled', edition)] });
  return announcements;
}

export function adminChannel(record: KickoffChannelRecord | null): KickoffAdminChannel | null {
  if (!record) return null;
  const channelId = record.mode === 'dedicated' ? record.channelId : null;
  if (record.deletedAt) return { status: 'deleted', channelId };
  if (record.archivedAt) return { status: 'archived', channelId };
  if (record.lostAt) return { status: 'lost', channelId };
  return { status: record.mode, channelId };
}

export function channelDeleteAt(record: KickoffChannelRecord, settings: KickoffAdminSettings): Date | null {
  if (record.mode !== 'dedicated' || !record.archivedAt || record.deletedAt || record.lostAt) return null;
  const days = settings.channel.deleteAfterDays;
  return days > 0 ? new Date(record.archivedAt.getTime() + days * DAY_MS) : null;
}

class ChannelSession {
  constructor(
    public record: KickoffChannelRecord,
    readonly settings: KickoffAdminSettings,
  ) {}

  get ownsChannel(): boolean {
    return this.record.mode === 'dedicated' && !this.record.lostAt && Boolean(this.record.channelId);
  }

  get target(): string | null {
    return this.ownsChannel ? this.record.channelId : this.settings.announceChannelId;
  }
}

export class KickoffChannelService implements KickoffAnnouncer {
  private readonly queues = new Map<string, Promise<unknown>>();
  private readonly warned = new Set<string>();

  constructor(private readonly deps: KickoffChannelDeps) {}

  announce(kind: KickoffAnnouncement, edition: KickoffEditionRecord, settings: KickoffAdminSettings): Promise<void> {
    return this.serialized(edition.id, () => this.publish(kind, edition, settings));
  }

  async sync(): Promise<void> {
    const settings = await this.deps.settings.get();
    for (const record of await this.deps.store.maintained()) {
      await this.serialized(record.editionId, () => this.maintain(record.editionId, settings)).catch(error =>
        this.warnOnce(`sync:${record.editionId}:${(error as Error).message}`, `Salon de la Kickoff non mis à jour, nouvel essai dans 5 minutes : ${(error as Error).message}`),
      );
    }
  }

  private async publish(kind: KickoffAnnouncement, edition: KickoffEditionRecord, settings: KickoffAdminSettings): Promise<void> {
    const record = (await this.deps.store.byEdition(edition.id)) ?? (kind === 'open' ? await this.setup(edition, settings) : null);
    if (!record) {
      if (settings.announceChannelId) await this.deps.gateway.post(settings.announceChannelId, [kickoffAnnouncement(kind, edition)]);
      return;
    }
    await this.bringUpToDate(new ChannelSession(record, settings), edition);
  }

  private async bringUpToDate(session: ChannelSession, edition: KickoffEditionRecord): Promise<void> {
    if (!session.record.tracker) {
      await this.refreshTracker(session, edition).catch(error => this.warnOnce(`tracker:${edition.id}`, `Suivi de l’édition #${edition.number} non publié : ${(error as Error).message}`));
    }
    await this.postMissing(session, edition);
    if (TERMINAL.includes(edition.status)) await this.archive(session, edition);
    else await this.refreshTracker(session, edition);
  }

  private async postMissing(session: ChannelSession, edition: KickoffEditionRecord): Promise<void> {
    const { editionId } = session.record;
    for (const { key, message } of channelAnnouncements(edition)) {
      if (session.record.posted.includes(key) || !(await this.deps.store.claim(editionId, key))) continue;
      try {
        await this.post(session, message);
      } catch (error) {
        await this.deps.store.release(editionId, key);
        throw error;
      }
      session.record = { ...session.record, posted: [...session.record.posted, key] };
      if (key === 'open') await this.pointToChannel(session, edition);
    }
  }

  private async setup(edition: KickoffEditionRecord, settings: KickoffAdminSettings): Promise<KickoffChannelRecord | null> {
    if (!settings.channel.enabled) return null;
    const base = { editionId: edition.id, tracker: null, posted: [], lostAt: null, archivedAt: null, deletedAt: null, createdAt: this.deps.now() };
    let record: KickoffChannelRecord;
    try {
      const categoryId = await this.deps.gateway.resolveCategory(settings.channel.categoryId);
      record = { ...base, mode: 'dedicated', channelId: await this.deps.gateway.createChannel(kickoffChannelName(edition), categoryId) };
    } catch (error) {
      const fallback = settings.announceChannelId ? 'le tournoi se suit dans le salon des annonces' : 'aucun salon d’annonce n’est réglé, rien ne sera publié';
      await this.deps.warn(`Salon de l’édition #${edition.number} non créé (${(error as Error).message}) : ${fallback}.`);
      record = { ...base, mode: 'fallback', channelId: null };
    }
    const created = await this.deps.store.create(record).catch(async error => {
      if (record.channelId) await this.deps.gateway.delete(record.channelId).catch(() => undefined);
      throw error;
    });
    if (created) return record;
    if (record.channelId) await this.deps.gateway.delete(record.channelId);
    return this.deps.store.byEdition(edition.id);
  }

  private async maintain(editionId: string, settings: KickoffAdminSettings): Promise<void> {
    const record = await this.deps.store.byEdition(editionId);
    if (!record || record.deletedAt) return;
    const session = new ChannelSession(record, settings);
    if (record.archivedAt) {
      const deleteAt = channelDeleteAt(record, settings);
      if (deleteAt && this.deps.now() >= deleteAt) await this.deleteChannel(session);
      return;
    }
    const edition = await this.deps.editions.byId(editionId);
    if (edition) await this.bringUpToDate(session, edition);
  }

  private async refreshTracker(session: ChannelSession, edition: KickoffEditionRecord): Promise<void> {
    const message = trackerMessage(edition, Boolean(session.record.archivedAt));
    const signature = signatureOf(message);
    const { tracker, deletedAt } = session.record;
    const target = session.target;
    if (!target || deletedAt) return;
    if (tracker?.channelId === target) {
      if (tracker.signature === signature) return;
      const edited = await this.onChannel(session, () => this.deps.gateway.edit(target, tracker.messageId, message));
      if (edited === true) {
        await this.patch(session, { tracker: { ...tracker, signature } });
        return;
      }
      if (session.record.archivedAt) return;
      if (edited === 'gone') return this.refreshTracker(session, edition);
    }
    const posted = await this.post(session, message);
    if (posted) await this.patch(session, { tracker: posted === 'gone' ? null : { channelId: posted.channelId, messageId: posted.messageId, signature } });
  }

  private async post(session: ChannelSession, message: KickoffMessage): Promise<{ channelId: string; messageId: string } | 'gone' | null> {
    const target = session.target;
    if (!target || session.record.deletedAt) return null;
    const messageId = await this.onChannel(session, () => this.deps.gateway.post(target, message));
    if (messageId !== 'gone') return { channelId: target, messageId };
    return (await this.post(session, message)) ?? 'gone';
  }

  private async onChannel<T>(session: ChannelSession, action: () => Promise<T>): Promise<T | 'gone'> {
    const owned = session.ownsChannel;
    try {
      return await action();
    } catch (error) {
      if (!(error instanceof KickoffChannelGoneError) || !owned) throw error;
      await this.markLost(session);
      return 'gone';
    }
  }

  private async markLost(session: ChannelSession): Promise<void> {
    const now = this.deps.now();
    const patch: KickoffChannelPatch = session.record.archivedAt ? { lostAt: now, deletedAt: now } : { lostAt: now, tracker: null };
    await this.patch(session, patch);
    if (session.record.deletedAt) return;
    await this.deps.warn(
      session.settings.announceChannelId
        ? `Le salon du tournoi <#${session.record.channelId}> a été supprimé : la suite part dans <#${session.settings.announceChannelId}>.`
        : `Le salon du tournoi <#${session.record.channelId}> a été supprimé et aucun salon d’annonce n’est réglé : plus rien n’est publié.`,
    );
  }

  private async pointToChannel(session: ChannelSession, edition: KickoffEditionRecord): Promise<void> {
    const announceId = session.settings.announceChannelId;
    if (!session.ownsChannel || !announceId || announceId === session.record.channelId) return;
    try {
      await this.deps.gateway.post(announceId, [kickoffAnnouncement('open', edition, session.record.channelId!)]);
    } catch (error) {
      await this.deps.warn(`Annonce de l’édition #${edition.number} non publiée dans <#${announceId}> : ${(error as Error).message}`);
    }
  }

  private async archive(session: ChannelSession, edition: KickoffEditionRecord): Promise<void> {
    if (session.record.archivedAt) return;
    if (session.ownsChannel) {
      const channelId = session.record.channelId!;
      try {
        await this.onChannel(session, () => this.deps.gateway.archive(channelId, session.settings.channel.archiveCategoryId));
      } catch (error) {
        await this.warnOnce(`archive:${edition.id}`, `Salon <#${channelId}> de l’édition #${edition.number} non archivé, nouvel essai dans 5 minutes : ${(error as Error).message}`);
        return;
      }
    }
    await this.patch(session, { archivedAt: this.deps.now() });
    await this.refreshTracker(session, edition);
  }

  private async deleteChannel(session: ChannelSession): Promise<void> {
    try {
      await this.deps.gateway.delete(session.record.channelId!);
    } catch (error) {
      await this.warnOnce(`delete:${session.record.editionId}`, `Salon <#${session.record.channelId}> non supprimé, nouvel essai dans 5 minutes : ${(error as Error).message}`);
      return;
    }
    await this.patch(session, { deletedAt: this.deps.now() });
  }

  private async patch(session: ChannelSession, patch: KickoffChannelPatch): Promise<void> {
    session.record = { ...session.record, ...patch };
    await this.deps.store.update(session.record.editionId, patch);
  }

  private async warnOnce(key: string, message: string): Promise<void> {
    if (this.warned.has(key)) return;
    this.warned.add(key);
    await this.deps.warn(message);
  }

  private serialized<T>(key: string, task: () => Promise<T>): Promise<T> {
    const previous = this.queues.get(key) ?? Promise.resolve();
    const run = previous.catch(() => undefined).then(task);
    const settled = run.catch(() => undefined);
    this.queues.set(key, settled);
    void settled.then(() => {
      if (this.queues.get(key) === settled) this.queues.delete(key);
    });
    return run;
  }
}
